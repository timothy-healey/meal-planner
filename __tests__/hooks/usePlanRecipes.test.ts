import { renderHook, act, waitFor } from '@testing-library/react-native';
import { usePlanRecipes } from '../../hooks/usePlanRecipes';
import { reDeriveActivePlan } from '../../lib/plan/reDeriveActivePlan';

jest.mock('../../lib/plan/reDeriveActivePlan', () => ({
  reDeriveActivePlan: jest.fn().mockResolvedValue(undefined),
}));

const mockDb = {
  getAllAsync: jest.fn().mockResolvedValue([]),
  getFirstAsync: jest.fn().mockResolvedValue(null),
  runAsync: jest.fn().mockResolvedValue(undefined),
};
const mockBump = jest.fn();
const mockVersion = { current: 0 };
jest.mock('../../providers/DatabaseProvider', () => ({
  useDb: () => mockDb,
  usePlanVersion: () => ({ planVersion: mockVersion.current, bumpPlanVersion: mockBump }),
}));

async function mounted(planId: string | null = 'p1') {
  const { result } = renderHook(() => usePlanRecipes(planId));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

describe('usePlanRecipes', () => {
  beforeEach(() => {
    mockDb.getAllAsync.mockReset().mockResolvedValue([]);
    mockDb.runAsync.mockReset().mockResolvedValue(undefined);
    mockBump.mockReset();
    (reDeriveActivePlan as jest.Mock).mockClear();
  });

  it('adds a recipe with the given target serves', async () => {
    const result = await mounted();
    await act(async () => { await result.current.addRecipe('r1', 4); });
    const insert = mockDb.runAsync.mock.calls
      .find((c) => String(c[0]).includes('INSERT OR REPLACE INTO plan_recipes'));
    expect(insert?.[1]).toEqual(expect.arrayContaining(['p1', 'r1', 4]));
  });

  it('clamps target serves to at least one', async () => {
    const result = await mounted();
    await act(async () => { await result.current.setServes('r1', 0); });
    const update = mockDb.runAsync.mock.calls
      .find((c) => String(c[0]).includes('UPDATE plan_recipes'));
    expect(update?.[1][0]).toBe(1);
  });

  it('rounds a fractional target', async () => {
    const result = await mounted();
    await act(async () => { await result.current.setServes('r1', 4.6); });
    const update = mockDb.runAsync.mock.calls
      .find((c) => String(c[0]).includes('UPDATE plan_recipes'));
    expect(update?.[1][0]).toBe(5);
  });

  it('removes a recipe from the plan', async () => {
    const result = await mounted();
    await act(async () => { await result.current.removeRecipe('r1'); });
    expect(mockDb.runAsync).toHaveBeenCalledWith(
      'DELETE FROM plan_recipes WHERE plan_id = ? AND recipe_id = ?', ['p1', 'r1']);
  });

  it('reloads when the plan changes elsewhere, such as a recipe being deleted', async () => {
    mockDb.getAllAsync.mockResolvedValue([
      { id: 'pr1', plan_id: 'p1', recipe_id: 'r1', target_serves: 4, sort_order: 0 },
    ]);
    const { result, rerender } = renderHook(() => usePlanRecipes('p1'));
    await waitFor(() => expect(result.current.rows).toHaveLength(1));

    mockDb.getAllAsync.mockResolvedValue([]);
    mockVersion.current++;
    rerender({});
    await waitFor(() => expect(result.current.rows).toHaveLength(0));
  });

  it('re-derives after every mutation', async () => {
    const result = await mounted();
    await act(async () => { await result.current.addRecipe('r1', 4); });
    await act(async () => { await result.current.setServes('r1', 6); });
    await act(async () => { await result.current.removeRecipe('r1'); });
    expect(reDeriveActivePlan).toHaveBeenCalledTimes(3);
  });

  it('bumps the plan version so consumers re-read', async () => {
    const result = await mounted();
    await act(async () => { await result.current.derivePlanList(); });
    expect(mockBump).toHaveBeenCalled();
  });

  it('appends new recipes after existing ones', async () => {
    mockDb.getAllAsync.mockResolvedValue([
      { id: 'pr1', plan_id: 'p1', recipe_id: 'r1', target_serves: 4, sort_order: 0 },
      { id: 'pr2', plan_id: 'p1', recipe_id: 'r2', target_serves: 4, sort_order: 1 },
    ]);
    const result = await mounted();
    await act(async () => { await result.current.addRecipe('r3', 2); });
    const insert = mockDb.runAsync.mock.calls
      .find((c) => String(c[0]).includes('INSERT OR REPLACE INTO plan_recipes'));
    expect(insert?.[1][4]).toBe(2);
  });

  it('adds several recipes with increasing sort order and one re-derivation', async () => {
    const result = await mounted();
    await act(async () => {
      await result.current.addRecipes([
        { recipeId: 'r1', targetServes: 4 },
        { recipeId: 'r2', targetServes: 0 },
        { recipeId: 'r3', targetServes: 2.6 },
      ]);
    });
    const inserts = mockDb.runAsync.mock.calls
      .filter((c) => String(c[0]).includes('INSERT OR REPLACE INTO plan_recipes'));
    expect(inserts.map((c) => c[1][4])).toEqual([0, 1, 2]);
    expect(inserts.map((c) => c[1][2])).toEqual(['r1', 'r2', 'r3']);
    expect(inserts.map((c) => c[1][3])).toEqual([4, 1, 3]);
    expect(reDeriveActivePlan).toHaveBeenCalledTimes(1);
  });

  it('leaves a recipe already in the plan alone, keeping its serves', async () => {
    mockDb.getAllAsync.mockResolvedValue([
      { id: 'pr1', plan_id: 'p1', recipe_id: 'r1', target_serves: 9, sort_order: 0 },
    ]);
    const result = await mounted();
    await act(async () => { await result.current.addRecipe('r1', 4); });
    expect(mockDb.runAsync).not.toHaveBeenCalled();
  });

  it('finishes one edit, list rebuild included, before starting the next', async () => {
    const order: string[] = [];
    mockDb.runAsync.mockImplementation(async (_sql: string, p: unknown[]) => { order.push(`write ${p[2]}`); });
    (reDeriveActivePlan as jest.Mock).mockImplementation(async () => {
      order.push('rebuild starts');
      await new Promise((r) => setTimeout(r, 5));
      order.push('rebuild ends');
    });
    const result = await mounted();
    await act(async () => {
      await Promise.all([result.current.addRecipe('r1', 4), result.current.addRecipe('r2', 4)]);
    });
    expect(order).toEqual([
      'write r1', 'rebuild starts', 'rebuild ends', 'write r2', 'rebuild starts', 'rebuild ends',
    ]);
    (reDeriveActivePlan as jest.Mock).mockReset().mockResolvedValue(undefined);
  });

  it('does nothing when adding an empty list', async () => {
    const result = await mounted();
    await act(async () => { await result.current.addRecipes([]); });
    expect(mockDb.runAsync).not.toHaveBeenCalled();
    expect(reDeriveActivePlan).not.toHaveBeenCalled();
  });

  it('is inert without a plan', async () => {
    const result = await mounted(null);
    await act(async () => { await result.current.addRecipe('r1', 4); });
    expect(mockDb.runAsync).not.toHaveBeenCalled();
  });
});
