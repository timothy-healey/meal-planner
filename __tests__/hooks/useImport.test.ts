import { renderHook, act } from '@testing-library/react-native';
import { useImport } from '../../hooks/useImport';
import { readPickedJson } from '../../lib/import/readPickedJson';
import { transformPlan } from '../../lib/import/transform';
import { fetchRecipeImages } from '../../lib/recipes/images';

jest.mock('../../lib/import/readPickedJson', () => ({ readPickedJson: jest.fn() }));
jest.mock('../../lib/import/validate', () => ({
  ...jest.requireActual('../../lib/import/validate'),
  validatePlan: jest.fn(),
}));
jest.mock('../../lib/import/transform', () => ({ transformPlan: jest.fn() }));
jest.mock('../../lib/import/upsertRecipes', () => ({
  upsertRecipes: jest.fn().mockResolvedValue({ added: [], updated: [] }),
}));
jest.mock('../../lib/recipes/images', () => ({ fetchRecipeImages: jest.fn() }));

const mockBump = jest.fn();
const mockDb = { runAsync: jest.fn() };
jest.mock('../../providers/DatabaseProvider', () => ({
  useDb: () => mockDb,
  usePlanVersion: () => ({ bumpPlanVersion: mockBump }),
}));

const plan = (...recipes: { id: string; image_url?: string }[]) => ({ recipes });

beforeEach(() => {
  jest.clearAllMocks();
  (transformPlan as jest.Mock).mockReturnValue({
    weeklyPlan: { id: 'w1' }, recipes: [{ id: 'a' }, { id: 'b' }], shoppingItems: [{ id: 's1' }],
  });
  (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved: 0, failed: 0 });
});

async function run(onSuccess?: () => void) {
  const { result } = renderHook(() => useImport(onSuccess));
  await act(async () => { await result.current.importPlan(); });
  return result;
}

describe('useImport — pictures', () => {
  it('fetches pictures for plan recipes with an image_url, after COMMIT', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(
      plan({ id: 'a', image_url: 'https://x/a.jpg' }, { id: 'b' }));
    let committedFirst = false;
    (fetchRecipeImages as jest.Mock).mockImplementation(async () => {
      committedFirst = mockDb.runAsync.mock.calls.some((c) => c[0] === 'COMMIT');
      return { saved: 1, failed: 0 };
    });
    const onSuccess = jest.fn();
    const result = await run(onSuccess);

    expect(fetchRecipeImages).toHaveBeenCalledTimes(1);
    expect((fetchRecipeImages as jest.Mock).mock.calls[0].slice(0, 2))
      .toEqual([mockDb, [{ recipeId: 'a', imageUrl: 'https://x/a.jpg' }]]);
    expect(committedFirst).toBe(true);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({ type: 'success', message: 'Plan loaded — 1 items, 2 recipes' });
  });

  it('says when a picture could not be downloaded', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(plan({ id: 'a', image_url: 'https://x/a.jpg' }));
    (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved: 0, failed: 1 });
    const result = await run();
    expect(result.current.status).toEqual({
      type: 'success', message: "Plan loaded — 1 items, 2 recipes. 1 picture couldn't be downloaded.",
    });
  });

  it('does not fetch when no plan recipe has a picture', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(plan({ id: 'a' }, { id: 'b' }));
    await run();
    expect(fetchRecipeImages).not.toHaveBeenCalled();
  });

  it('still reports success when fetching pictures throws', async () => {
    (readPickedJson as jest.Mock).mockResolvedValue(plan({ id: 'a', image_url: 'https://x/a.jpg' }));
    (fetchRecipeImages as jest.Mock).mockRejectedValue(new Error('boom'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const onSuccess = jest.fn();
    const result = await run(onSuccess);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual({ type: 'success', message: 'Plan loaded — 1 items, 2 recipes' });
  });

  it.each([
    [1, 2],
    [0, 1],
  ])('with %i picture(s) saved, bumps the plan version %i time(s)', async (saved, bumps) => {
    (readPickedJson as jest.Mock).mockResolvedValue(plan({ id: 'a', image_url: 'https://x/a.jpg' }));
    (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved, failed: 1 - saved });
    await run();
    expect(mockBump).toHaveBeenCalledTimes(bumps);
  });
});
