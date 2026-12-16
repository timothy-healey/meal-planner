import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';

/** Lets the user pick a JSON file and returns it parsed, or `'cancelled'`. Throws if it can't be read or parsed. */
export async function readPickedJson(): Promise<unknown | 'cancelled'> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
  if (result.canceled) return 'cancelled';

  // Copy to local cache first — content:// URIs from the picker can't be read directly on Android
  try {
    const src = new File(result.assets[0].uri);
    const dest = new File(Paths.cache, 'meal_plan_import.json');
    await src.copy(dest, { overwrite: true });
    const raw = await dest.text();
    dest.delete();
    return JSON.parse(raw);
  } catch {
    throw new Error('Could not read file — is it valid JSON?');
  }
}
