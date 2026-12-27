import { fetch } from 'expo/fetch';
import {
  RECIPE_IMAGE_DIR, deleteRecipeImage, fetchRecipeImages, recipeImageUri, storeRecipeImage,
} from '../../../lib/recipes/images';

/** An in-memory filesystem: uri -> bytes. */
const mockFs = new Map<string, Uint8Array>();

jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) =>
    parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri))
      .map((s, i) => (i === 0 ? s.replace(/\/+$/, '') : s.replace(/^\/+|\/+$/g, '')))
      .join('/');
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) { this.uri = join(parts); }
    create() {}
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) { this.uri = join(parts); }
    get exists() { return mockFs.has(this.uri); }
    write(bytes: Uint8Array) { mockFs.set(this.uri, bytes); }
    delete() {
      if (!mockFs.has(this.uri)) throw new Error(`no file at ${this.uri}`);
      mockFs.delete(this.uri);
    }
    async move(dest: { uri: string }) {
      const bytes = mockFs.get(this.uri);
      if (!bytes) throw new Error(`no file at ${this.uri}`);
      mockFs.delete(this.uri);
      mockFs.set(dest.uri, bytes);
      this.uri = dest.uri;
    }
  }
  return {
    File,
    Directory,
    Paths: { document: new Directory('file:///doc'), cache: new Directory('file:///cache') },
  };
});

let mockSize = { width: 1600, height: 1200 };
let mockRenderError: Error | null = null;
const mockResize = jest.fn();
const mockSave = jest.fn();
const mockRelease = jest.fn();
let mockSaveError: Error | null = null;
let mockSaveCount = 0;
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: {
    manipulate: (source: unknown) => {
      let size = { ...mockSize };
      const ctx = {
        release: mockRelease,
        resize: (s: { width?: number; height?: number }) => {
          mockResize(s);
          const scale = s.width ? s.width / size.width : s.height! / size.height;
          size = { width: Math.round(size.width * scale), height: Math.round(size.height * scale) };
          return ctx;
        },
        renderAsync: async () => {
          if (mockRenderError) throw mockRenderError;
          if (typeof source === 'string' && !mockFs.has(source)) throw new Error('no source');
          return {
            ...size,
            release: mockRelease,
            saveAsync: async (opts: unknown) => {
              mockSave(opts);
              if (mockSaveError) throw mockSaveError;
              const uri = `file:///cache/ImageManipulator/out-${++mockSaveCount}.jpg`;
              mockFs.set(uri, new Uint8Array([9]));
              return { uri, ...size };
            },
          };
        },
      };
      return ctx;
    },
  },
}));

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const IMAGE_DIR = `file:///doc/${RECIPE_IMAGE_DIR}`;
const imageFiles = () => [...mockFs.keys()].filter((u) => u.startsWith(`${IMAGE_DIR}/`));
const cacheFiles = () => [...mockFs.keys()].filter((u) => u.startsWith('file:///cache/'));

type Row = { image_file: string | null; image_source: string | null; image_url: string | null };
const rows = new Map<string, Row>();
const db = {
  getFirstAsync: jest.fn(async (_sql: string, params: string[]) => rows.get(params[0]) ?? null),
  runAsync: jest.fn(async () => ({ changes: 1 })),
};
const run = (requests: { recipeId: string; imageUrl: string }[], onProgress?: jest.Mock) =>
  fetchRecipeImages(db as never, requests, onProgress);

function respond(opts: { status?: number; type?: string | null; bytes?: () => Promise<Uint8Array> } = {}) {
  const status = opts.status ?? 200;
  const type = opts.type === undefined ? 'image/jpeg' : opts.type;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? type : null) },
    bytes: opts.bytes ?? (async () => new Uint8Array([1, 2, 3])),
  };
}

let warn: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFs.clear();
  rows.clear();
  mockSize = { width: 1600, height: 1200 };
  mockRenderError = null;
  mockSaveError = null;
  (fetch as jest.Mock).mockImplementation(async () => respond());
});
afterEach(() => warn.mockRestore());

describe('fetchRecipeImages', () => {
  it('skips a recipe whose picture the user chose', async () => {
    rows.set('r1', { image_file: 'mine.jpg', image_source: 'user', image_url: null });
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/new.jpg' }]);
    expect(fetch).not.toHaveBeenCalled();
    expect(db.runAsync).not.toHaveBeenCalled();
    expect(result).toEqual({ saved: 0, failed: 0 });
  });

  it('skips a recipe whose stored URL is unchanged and whose file is present', async () => {
    rows.set('r1', { image_file: 'r1-1.jpg', image_source: 'imported', image_url: 'https://x/a.jpg' });
    mockFs.set(`${IMAGE_DIR}/r1-1.jpg`, new Uint8Array([0]));
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);
    expect(fetch).not.toHaveBeenCalled();
    expect(result).toEqual({ saved: 0, failed: 0 });
  });

  it('re-downloads an unchanged URL whose file is missing (a backup restored on a new phone)', async () => {
    rows.set('r1', { image_file: 'r1-1.jpg', image_source: 'imported', image_url: 'https://x/a.jpg' });
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);
    expect(fetch).toHaveBeenCalledWith('https://x/a.jpg');
    expect(result).toEqual({ saved: 1, failed: 0 });
    const [, params] = db.runAsync.mock.calls[0] as unknown as [string, unknown[]];
    expect(params).toEqual([expect.stringMatching(/^r1-\d+\.jpg$/), 'https://x/a.jpg', 'r1']);
    expect(imageFiles()).toEqual([`${IMAGE_DIR}/${params[0]}`]);
  });

  it('skips a user picture even when its file is missing', async () => {
    rows.set('r1', { image_file: 'mine.jpg', image_source: 'user', image_url: null });
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);
    expect(fetch).not.toHaveBeenCalled();
    expect(result).toEqual({ saved: 0, failed: 0 });
  });

  it('keeps no file when the recipe was deleted while its picture downloaded', async () => {
    rows.set('r1', { image_file: null, image_source: null, image_url: null });
    db.runAsync.mockResolvedValueOnce({ changes: 0 });
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);
    expect(result).toEqual({ saved: 0, failed: 0 });
    expect(imageFiles()).toEqual([]);
    expect(cacheFiles()).toEqual([]);
  });

  it('replaces the file when the URL changed, and deletes the old file and the temp download', async () => {
    rows.set('r1', { image_file: 'r1-1.jpg', image_source: 'imported', image_url: 'https://x/old.jpg' });
    mockFs.set(`${IMAGE_DIR}/r1-1.jpg`, new Uint8Array([0]));

    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/new.jpg' }]);

    expect(result).toEqual({ saved: 1, failed: 0 });
    expect(fetch).toHaveBeenCalledWith('https://x/new.jpg');
    const [sql, params] = db.runAsync.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/UPDATE recipes SET image_file = \?, image_source = 'imported', image_url = \?/);
    expect(params).toEqual([expect.stringMatching(/^r1-\d+\.jpg$/), 'https://x/new.jpg', 'r1']);
    expect(imageFiles()).toEqual([`${IMAGE_DIR}/${params[0]}`]);
    expect(cacheFiles()).toEqual([]);
  });

  it.each([
    ['image/png', 'png'],
    ['image/webp', 'webp'],
    ['image/jpeg', 'jpg'],
    ['image/gif', 'jpg'],
  ])('names the temp download for %s with .%s', async (type, ext) => {
    rows.set('r1', { image_file: null, image_source: null, image_url: null });
    (fetch as jest.Mock).mockResolvedValue(respond({ type }));
    const seen: string[] = [];
    const realSet = mockFs.set.bind(mockFs);
    const spy = jest.spyOn(mockFs, 'set').mockImplementation((k, v) => { seen.push(k); return realSet(k, v); });
    await run([{ recipeId: 'r1', imageUrl: 'https://x/a' }]);
    spy.mockRestore();
    const temp = seen.find((u) => u.startsWith('file:///cache/recipe-image-'));
    expect(temp).toMatch(new RegExp(`\\.${ext}$`));
  });

  it('downloads a recipe that has no picture yet', async () => {
    rows.set('r1', { image_file: null, image_source: null, image_url: null });
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);
    expect(result).toEqual({ saved: 1, failed: 0 });
    expect(imageFiles()).toHaveLength(1);
  });

  it.each([
    ['a 403', respond({ status: 403, type: 'image/jpeg' })],
    ['a 404', respond({ status: 404, type: 'text/html' })],
    ['a login page', respond({ status: 200, type: 'text/html; charset=utf-8' })],
    ['no content type', respond({ status: 200, type: null })],
  ])('counts %s as failed and leaves no file', async (_label, response) => {
    rows.set('r1', { image_file: null, image_source: null, image_url: null });
    (fetch as jest.Mock).mockResolvedValue(response);

    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);

    expect(result).toEqual({ saved: 0, failed: 1 });
    expect(imageFiles()).toEqual([]);
    expect(cacheFiles()).toEqual([]);
    expect(db.runAsync).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });

  it('counts a download cut off part-way as failed and leaves no file', async () => {
    rows.set('r1', { image_file: null, image_source: null, image_url: null });
    (fetch as jest.Mock).mockResolvedValue(respond({
      bytes: async () => { throw new Error('connection reset'); },
    }));

    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);

    expect(result).toEqual({ saved: 0, failed: 1 });
    expect(imageFiles()).toEqual([]);
    expect(cacheFiles()).toEqual([]);
  });

  it('counts a resize that throws as failed, leaves no image file and deletes the temp download', async () => {
    rows.set('r1', { image_file: 'r1-1.jpg', image_source: 'imported', image_url: 'https://x/old.jpg' });
    mockFs.set(`${IMAGE_DIR}/r1-1.jpg`, new Uint8Array([0]));
    mockRenderError = new Error('cannot decode');

    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/new.jpg' }]);

    expect(result).toEqual({ saved: 0, failed: 1 });
    expect(imageFiles()).toEqual([`${IMAGE_DIR}/r1-1.jpg`]); // the old picture stays
    expect(cacheFiles()).toEqual([]);
    expect(db.runAsync).not.toHaveBeenCalled();
  });

  it('counts a failed database update as failed and removes the new file', async () => {
    rows.set('r1', { image_file: null, image_source: null, image_url: null });
    db.runAsync.mockRejectedValueOnce(new Error('locked'));
    const result = await run([{ recipeId: 'r1', imageUrl: 'https://x/a.jpg' }]);
    expect(result).toEqual({ saved: 0, failed: 1 });
    expect(imageFiles()).toEqual([]);
    expect(cacheFiles()).toEqual([]);
  });

  it('never has more than 2 downloads in flight', async () => {
    let inFlight = 0;
    let peak = 0;
    (fetch as jest.Mock).mockImplementation(async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      return respond({
        bytes: async () => {
          await new Promise((r) => setTimeout(r, 5));
          inFlight--;
          return new Uint8Array([1]);
        },
      });
    });
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    for (const id of ids) rows.set(id, { image_file: null, image_source: null, image_url: null });

    const result = await run(ids.map((id) => ({ recipeId: id, imageUrl: `https://x/${id}.jpg` })));

    expect(result).toEqual({ saved: 6, failed: 0 });
    expect(peak).toBe(2);
  });

  it('reports progress after each request, skipped or not', async () => {
    rows.set('a', { image_file: null, image_source: 'user', image_url: null });
    rows.set('b', { image_file: null, image_source: null, image_url: null });
    const onProgress = jest.fn();
    await run([
      { recipeId: 'a', imageUrl: 'https://x/a.jpg' },
      { recipeId: 'b', imageUrl: 'https://x/b.jpg' },
    ], onProgress);
    expect(onProgress.mock.calls).toEqual([[1, 2], [2, 2]]);
  });
});

describe('storeRecipeImage', () => {
  beforeEach(() => mockFs.set('file:///cache/src', new Uint8Array([1])));

  it('resizes the long edge to 800 px and saves a 0.7 JPEG into the image directory', async () => {
    mockSize = { width: 1200, height: 2400 };
    const name = await storeRecipeImage('file:///cache/src', 'r1');
    expect(mockResize).toHaveBeenCalledWith({ height: 800 });
    expect(mockSave).toHaveBeenCalledWith({ compress: 0.7, format: 'jpeg' });
    expect(name).toMatch(/^r1-\d+\.jpg$/);
    expect(imageFiles()).toEqual([`${IMAGE_DIR}/${name}`]);
    expect(cacheFiles()).toEqual(['file:///cache/src']); // the caller owns the source
  });

  it('releases every native image reference once saved', async () => {
    await storeRecipeImage('file:///cache/src', 'r1');
    expect(mockRelease).toHaveBeenCalledTimes(4); // two contexts, the original and the resized image
  });

  it('releases them when saving throws, and leaves no file', async () => {
    mockSaveError = new Error('disk full');
    await expect(storeRecipeImage('file:///cache/src', 'r1')).rejects.toThrow('disk full');
    expect(mockRelease).toHaveBeenCalledTimes(4);
    expect(imageFiles()).toEqual([]);
  });

  it('resizes a landscape picture by width', async () => {
    mockSize = { width: 2000, height: 1000 };
    await storeRecipeImage('file:///cache/src', 'r1');
    expect(mockResize).toHaveBeenCalledWith({ width: 800 });
  });

  it('does not enlarge a picture already within 800 px', async () => {
    mockSize = { width: 640, height: 480 };
    await storeRecipeImage('file:///cache/src', 'r1');
    expect(mockResize).not.toHaveBeenCalled();
    expect(mockSave).toHaveBeenCalledWith({ compress: 0.7, format: 'jpeg' });
  });
});

describe('recipeImageUri', () => {
  it('returns null for no name', () => {
    expect(recipeImageUri(null)).toBeNull();
  });

  it('returns null for a name whose file does not exist', () => {
    expect(recipeImageUri('r1-1.jpg')).toBeNull();
  });

  it('returns the file URI when the file exists', () => {
    mockFs.set(`${IMAGE_DIR}/r1-1.jpg`, new Uint8Array([0]));
    expect(recipeImageUri('r1-1.jpg')).toBe(`${IMAGE_DIR}/r1-1.jpg`);
  });
});

describe('deleteRecipeImage', () => {
  it('deletes the file', async () => {
    mockFs.set(`${IMAGE_DIR}/r1-1.jpg`, new Uint8Array([0]));
    await deleteRecipeImage('r1-1.jpg');
    expect(imageFiles()).toEqual([]);
  });

  it('is a no-op for a missing file or no name', async () => {
    await expect(deleteRecipeImage('gone.jpg')).resolves.toBeUndefined();
    await expect(deleteRecipeImage(null)).resolves.toBeUndefined();
  });
});
