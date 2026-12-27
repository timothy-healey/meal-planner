import { fetch } from 'expo/fetch';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { RecipeImageSource } from '../../types/db';

/** Our own copies of recipe pictures, under `Paths.document`. The database stores only the filename. */
export const RECIPE_IMAGE_DIR = 'recipe-images';

const LONG_EDGE = 800;
const JPEG_QUALITY = 0.7;
const CONCURRENCY = 2;

export interface ImageRequest { recipeId: string; imageUrl: string }

const imageFile = (name: string) => new File(Paths.document, RECIPE_IMAGE_DIR, name);
/** Recipe ids come from import files; keep them from forming a path. */
const safeName = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '_');

/** The file URI if the file exists, else null (a backup restored on a new phone has the name, no file). */
export function recipeImageUri(name: string | null): string | null {
  if (!name) return null;
  const file = imageFile(name);
  return file.exists ? file.uri : null;
}

/**
 * Resizes to 800 px on the long edge, saves as JPEG and moves the result into the image directory.
 * Returns the new filename. Nothing lands in the directory unless the resize succeeded.
 */
export async function storeRecipeImage(sourceUri: string, recipeId: string): Promise<string> {
  // Each render and context holds native memory until released.
  const toRelease: { release(): void }[] = [];
  let saved: { uri: string };
  try {
    const first = ImageManipulator.manipulate(sourceUri);
    toRelease.push(first);
    const original = await first.renderAsync();
    toRelease.push(original);
    const { width, height } = original;
    const context = ImageManipulator.manipulate(original);
    toRelease.push(context);
    if (Math.max(width, height) > LONG_EDGE) {
      context.resize(width >= height ? { width: LONG_EDGE } : { height: LONG_EDGE });
    }
    const resized = await context.renderAsync();
    toRelease.push(resized);
    saved = await resized.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
  } finally {
    for (const ref of toRelease) {
      try { ref.release(); } catch { /* already released */ }
    }
  }

  const output = new File(saved.uri);
  try {
    const dir = new Directory(Paths.document, RECIPE_IMAGE_DIR);
    dir.create({ idempotent: true, intermediates: true });
    const name = `${safeName(recipeId)}-${Date.now()}.jpg`;
    await output.move(imageFile(name));
    return name;
  } catch (e) {
    if (output.exists) output.delete();
    throw e;
  }
}

/** Deletes a stored picture; a no-op when there's no name or no file. */
export async function deleteRecipeImage(name: string | null): Promise<void> {
  if (!name) return;
  const file = imageFile(name);
  if (file.exists) file.delete();
}

type StoredImage = { image_file: string | null; image_source: RecipeImageSource | null; image_url: string | null };
type Outcome = 'saved' | 'failed' | 'skipped';

async function fetchOne(db: SQLiteDatabase, { recipeId, imageUrl }: ImageRequest): Promise<Outcome> {
  const row = await db.getFirstAsync<StoredImage>(
    'SELECT image_file, image_source, image_url FROM recipes WHERE id = ?', [recipeId]);
  if (!row || row.image_source === 'user') return 'skipped';
  // Same URL and the file is here: nothing to do. Same URL but no file (a backup restored on a
  // new phone) is downloaded again.
  if (row.image_url === imageUrl && recipeImageUri(row.image_file) !== null) return 'skipped';

  // Download into the cache first: a cut-off or rejected download never reaches the image directory.
  let temp: File | null = null;
  let stored: string | null = null;
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    if (!type.startsWith('image/')) throw new Error(`Not an image: ${type || 'no type'}`);
    // The decoder wants a recognisable extension on the file name.
    const ext = type.startsWith('image/png') ? 'png' : type.startsWith('image/webp') ? 'webp' : 'jpg';
    temp = new File(Paths.cache, `recipe-image-${safeName(recipeId)}-${Date.now()}.${ext}`);
    temp.write(await response.bytes());

    stored = await storeRecipeImage(temp.uri, recipeId);
    const { changes } = await db.runAsync(
      `UPDATE recipes SET image_file = ?, image_source = 'imported', image_url = ? WHERE id = ?`,
      [stored, imageUrl, recipeId]);
    if (changes === 0) {
      // The recipe was deleted while its picture downloaded.
      await deleteRecipeImage(stored).catch(() => {});
      return 'skipped';
    }
  } catch (e) {
    if (stored) await deleteRecipeImage(stored).catch(() => {});
    console.warn(`Couldn't download the picture for recipe ${recipeId}`, e);
    return 'failed';
  } finally {
    try { if (temp?.exists) temp.delete(); } catch { /* the cache is the system's to clear */ }
  }
  if (row.image_file && row.image_file !== stored) {
    await deleteRecipeImage(row.image_file).catch(() => {});
  }
  return 'saved';
}

/**
 * Downloads each recipe's picture, at most 2 at a time, and keeps a resized copy.
 * Skips recipes whose picture the user chose, and those whose URL hasn't changed and whose file is present.
 * Never throws per request.
 */
export async function fetchRecipeImages(
  db: SQLiteDatabase,
  requests: ImageRequest[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ saved: number; failed: number }> {
  let saved = 0;
  let failed = 0;
  let done = 0;
  let next = 0;

  const worker = async () => {
    while (next < requests.length) {
      const request = requests[next++];
      let outcome: Outcome;
      try {
        outcome = await fetchOne(db, request);
      } catch (e) {
        console.warn(`Couldn't download the picture for recipe ${request.recipeId}`, e);
        outcome = 'failed';
      }
      if (outcome === 'saved') saved++;
      if (outcome === 'failed') failed++;
      onProgress?.(++done, requests.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, requests.length) }, worker));
  return { saved, failed };
}
