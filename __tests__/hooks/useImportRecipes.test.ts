import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useImportRecipes } from '../../hooks/useImportRecipes';
import { readPickedJson } from '../../lib/import/readPickedJson';
import { upsertRecipes } from '../../lib/import/upsertRecipes';
import { reDeriveActivePlan } from '../../lib/plan/reDeriveActivePlan';
import { fetchRecipeImages } from '../../lib/recipes/images';

jest.mock('../../lib/import/readPickedJson', () => ({ readPickedJson: jest.fn() }));
jest.mock('../../lib/import/upsertRecipes', () => ({ upsertRecipes: jest.fn() }));
jest.mock('../../lib/plan/reDeriveActivePlan', () => ({
  reDeriveActivePlan: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../lib/recipes/images', () => ({ fetchRecipeImages: jest.fn() }));

const mockBump = jest.fn();
const mockDb = { runAsync: jest.fn(), getFirstAsync: jest.fn() };
jest.mock('../../providers/DatabaseProvider', () => ({
  useDb: () => mockDb,
  usePlanVersion: () => ({ bumpPlanVersion: mockBump }),
}));

const recipe = (id: string) => ({
  id, title: id, meal_type: 'dinner', servings: 2, calories_per_serve: 1,
  protein_per_serve_g: 1, cook_method: 'x', prep_minutes: 1, cook_minutes: 1,
  ingredients: [], method_steps: [],
});
const file = (...ids: string[]) =>
  ({ schema_version: '1', kind: 'recipe_library', recipes: ids.map(recipe) });

const sqls = () => mockDb.runAsync.mock.calls.map((c) => String(c[0]));

async function run() {
  const { result } = renderHook(() => useImportRecipes());
  await act(async () => { await result.current.importRecipes(); });
  return result;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.getFirstAsync.mockResolvedValue(null);
  (upsertRecipes as jest.Mock).mockResolvedValue({ added: ['a'], updated: ['b', 'c'] });
  (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved: 0, failed: 0 });
});

describe('useImportRecipes', () => {
  it('commits the upsert, touches no plan tables, and reports counts', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a', 'b', 'c'));
    const result = await run();
    expect(sqls()).toEqual(['BEGIN', 'COMMIT']);
    expect(sqls().join()).not.toMatch(/weekly_plans|shopping_items/);
    expect(result.current.status).toEqual({ type: 'success', message: 'Added 1 recipe, updated 2.' });
    expect(mockBump).toHaveBeenCalledTimes(1);
  });

  it('pluralises added and updated counts', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a'));
    (upsertRecipes as jest.Mock).mockResolvedValue({ added: ['a', 'b'], updated: ['c'] });
    const result = await run();
    expect(result.current.status).toEqual({ type: 'success', message: 'Added 2 recipes, updated 1.' });
  });

  it('re-derives when an updated recipe is in the active plan', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a', 'b', 'c'));
    mockDb.getFirstAsync.mockResolvedValue({ x: 1 });
    await run();
    expect(mockDb.getFirstAsync.mock.calls[0][1]).toEqual(['b', 'c']);
    expect(reDeriveActivePlan).toHaveBeenCalledWith(mockDb);
  });

  it('still reports success and bumps when re-deriving throws', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a', 'b', 'c'));
    mockDb.getFirstAsync.mockResolvedValue({ x: 1 });
    (reDeriveActivePlan as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const onSuccess = jest.fn();
    const { result } = renderHook(() => useImportRecipes(onSuccess));
    await act(async () => { await result.current.importRecipes(); });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(mockBump).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalled();
    expect(result.current.status).toEqual({ type: 'success', message: 'Added 1 recipe, updated 2.' });
  });

  it('does not re-derive when no updated recipe is in the active plan', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a', 'b', 'c'));
    await run();
    expect(reDeriveActivePlan).not.toHaveBeenCalled();
  });

  it('does not even look for the plan when only recipes were added', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a'));
    (upsertRecipes as jest.Mock).mockResolvedValue({ added: ['a'], updated: [] });
    await run();
    expect(mockDb.getFirstAsync).not.toHaveBeenCalled();
    expect(reDeriveActivePlan).not.toHaveBeenCalled();
  });

  it('shows the validator message and opens no transaction for an invalid file', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue({ kind: 'meal_plan' });
    const result = await run();
    expect(mockDb.runAsync).not.toHaveBeenCalled();
    expect(upsertRecipes).not.toHaveBeenCalled();
    expect(result.current.status).toEqual({
      type: 'error', message: 'This is a meal plan file. Import it as a plan, not recipes.',
    });
  });

  it('rolls back on a database failure mid-upsert', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a'));
    (upsertRecipes as jest.Mock).mockRejectedValue(new Error('disk'));
    const result = await run();
    expect(sqls()).toEqual(['BEGIN', 'ROLLBACK']);
    expect(mockBump).not.toHaveBeenCalled();
    expect(result.current.status).toEqual({ type: 'error', message: 'Database error — please try again' });
  });

  it('still reports the database error when ROLLBACK itself fails', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a'));
    (upsertRecipes as jest.Mock).mockRejectedValue(new Error('disk'));
    mockDb.runAsync.mockImplementation(async (sql: string) => {
      if (sql === 'ROLLBACK') throw new Error('no transaction');
    });
    const result = await run();
    mockDb.runAsync.mockReset();
    expect(result.current.status).toEqual({ type: 'error', message: 'Database error — please try again' });
  });

  it('returns to idle when the picker is cancelled', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue('cancelled');
    const result = await run();
    expect(result.current.status).toEqual({ type: 'idle' });
    expect(mockDb.runAsync).not.toHaveBeenCalled();
  });

  it('shows the read error when the file cannot be parsed', async () => {
    (readPickedJson as jest.Mock).mockRejectedValue(new Error('Could not read file — is it valid JSON?'));
    const result = await run();
    expect(result.current.status).toEqual({ type: 'error', message: 'Could not read file — is it valid JSON?' });
  });
});

describe('useImportRecipes — pictures', () => {
  const withUrl = (id: string, image_url?: unknown) => ({ ...recipe(id), image_url });
  const ids = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

  beforeEach(() => {
    (upsertRecipes as jest.Mock).mockResolvedValue({ added: ids(41, 'a'), updated: ids(13, 'u') });
  });

  it('shows "Fetching pictures…" while images run, then the counts', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue({
      schema_version: '1', kind: 'recipe_library', recipes: [withUrl('a', 'https://x/a.jpg')],
    });
    let finish!: (r: { saved: number; failed: number }) => void;
    (fetchRecipeImages as jest.Mock).mockReturnValue(new Promise((r) => { finish = r; }));
    const onSuccess = jest.fn();
    const { result } = renderHook(() => useImportRecipes(onSuccess));

    let running!: Promise<void>;
    act(() => { running = result.current.importRecipes(); });
    await waitFor(() => expect(result.current.status).toEqual({
      type: 'loading', message: 'Added 41 recipes, updated 13. Fetching pictures…',
    }));
    expect(onSuccess).not.toHaveBeenCalled();

    await act(async () => { finish({ saved: 1, failed: 0 }); await running; });
    expect(result.current.status).toEqual({ type: 'success', message: 'Added 41 recipes, updated 13.' });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it.each([
    [3, "Added 41 recipes, updated 13. 3 pictures couldn't be downloaded."],
    [1, "Added 41 recipes, updated 13. 1 picture couldn't be downloaded."],
  ])('says when %i picture(s) failed', async (failed, message) => {
    (readPickedJson as jest.Mock).mockResolvedValue({
      schema_version: '1', kind: 'recipe_library', recipes: [withUrl('a', 'https://x/a.jpg')],
    });
    (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved: 0, failed });
    const result = await run();
    expect(result.current.status).toEqual({ type: 'success', message });
  });

  it('requests only recipes with a non-blank image_url, trimmed', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue({
      schema_version: '1', kind: 'recipe_library',
      recipes: [withUrl('a', ' https://x/a.jpg '), withUrl('b'), withUrl('c', '   ')],
    });
    await run();
    expect(fetchRecipeImages).toHaveBeenCalledTimes(1);
    expect((fetchRecipeImages as jest.Mock).mock.calls[0].slice(0, 2))
      .toEqual([mockDb, [{ recipeId: 'a', imageUrl: 'https://x/a.jpg' }]]);
  });

  it('does not fetch at all when no recipe has a picture', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(file('a', 'b'));
    const result = await run();
    expect(fetchRecipeImages).not.toHaveBeenCalled();
    expect(result.current.status).toEqual({ type: 'success', message: 'Added 41 recipes, updated 13.' });
  });

  it('still reports success when fetching pictures throws', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue({
      schema_version: '1', kind: 'recipe_library', recipes: [withUrl('a', 'https://x/a.jpg')],
    });
    (fetchRecipeImages as jest.Mock).mockRejectedValue(new Error('boom'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const onSuccess = jest.fn();
    const { result } = renderHook(() => useImportRecipes(onSuccess));
    await act(async () => { await result.current.importRecipes(); });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({ type: 'success', message: 'Added 41 recipes, updated 13.' });
  });

  it.each([
    [1, 2],
    [0, 1],
  ])('with %i picture(s) saved, bumps the plan version %i time(s)', async (saved, bumps) => {
    (readPickedJson as jest.Mock).mockResolvedValue({
      schema_version: '1', kind: 'recipe_library', recipes: [withUrl('a', 'https://x/a.jpg')],
    });
    (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved, failed: 1 - saved });
    await run();
    expect(mockBump).toHaveBeenCalledTimes(bumps);
  });
});
