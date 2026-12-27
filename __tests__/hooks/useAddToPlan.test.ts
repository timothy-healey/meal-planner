import { Alert } from 'react-native';
import { renderHook, act } from '@testing-library/react-native';
import { useAddToPlan } from '../../hooks/useAddToPlan';

const mockState = {
  plan: null as unknown, loading: false, rowsLoading: false,
  rows: [] as { recipe_id: string; target_serves: number }[], items: [] as unknown[],
};
const mockCreate = jest.fn();
const mockAdd = jest.fn();
const mockRemove = jest.fn();
jest.mock('../../hooks/usePlan', () => ({
  usePlan: () => ({ plan: mockState.plan, loading: mockState.loading, createSelfBuiltPlan: mockCreate }),
}));
jest.mock('../../hooks/usePlanRecipes', () => ({
  usePlanRecipes: () => ({
    rows: mockState.rows, loading: mockState.rowsLoading, addRecipes: mockAdd, removeRecipe: mockRemove,
  }),
}));
jest.mock('../../hooks/useShoppingItems', () => ({ useShoppingItems: () => ({ items: mockState.items }) }));

const recipe = { id: 'r1', servings: 4 };

describe('useAddToPlan', () => {
  beforeEach(() => {
    Object.assign(mockState, { plan: null, loading: false, rowsLoading: false, rows: [], items: [] });
    mockCreate.mockReset().mockResolvedValue('new');
    mockAdd.mockReset().mockResolvedValue(undefined);
    mockRemove.mockReset().mockResolvedValue(undefined);
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => { (Alert.alert as jest.Mock).mockRestore(); });

  it("adds at the recipe's own serves to a plan built here", async () => {
    mockState.plan = { row: { id: 'p1', source: 'self_built' } };
    const { result } = renderHook(() => useAddToPlan());
    await act(async () => { result.current.add(recipe); });
    expect(mockAdd).toHaveBeenCalledWith([{ recipeId: 'r1', targetServes: 4 }], 'p1');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('starts one plan, not two, for quick taps with no plan', async () => {
    const { result } = renderHook(() => useAddToPlan());
    await act(async () => { result.current.add(recipe); result.current.add({ id: 'r2', servings: 2 }); });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockAdd.mock.calls.map((c) => [c[0][0].recipeId, c[1]])).toEqual([['r1', 'new'], ['r2', 'new']]);
  });

  it('asks before replacing an imported plan, naming what would be left behind', async () => {
    mockState.plan = { row: { id: 'p1', source: 'imported' } };
    mockState.items = [{ is_checked: 1, item_key: 'x' }];
    const { result } = renderHook(() => useAddToPlan());
    await act(async () => { result.current.add(recipe); });
    expect(mockCreate).not.toHaveBeenCalled();
    const [, body, buttons] = (Alert.alert as jest.Mock).mock.calls[0];
    expect(body).toMatch(/imported.*1 item is checked off/);
    await act(async () => { buttons[1].onPress(); });
    expect(mockAdd).toHaveBeenCalledWith([{ recipeId: 'r1', targetServes: 4 }], 'new');
  });

  it('says so when adding fails', async () => {
    mockState.plan = { row: { id: 'p1', source: 'self_built' } };
    mockAdd.mockRejectedValue(new Error('disk'));
    const { result } = renderHook(() => useAddToPlan());
    await act(async () => { result.current.add(recipe); });
    expect(Alert.alert).toHaveBeenCalledWith("Couldn't add that recipe.");
  });

  it('is ready once the plan and its recipes are read, and stays ready', () => {
    mockState.loading = true;
    const { result, rerender } = renderHook(() => useAddToPlan());
    expect(result.current.ready).toBe(false);
    mockState.loading = false; mockState.rowsLoading = true;
    rerender({});
    expect(result.current.ready).toBe(false);
    mockState.rowsLoading = false;
    rerender({});
    expect(result.current.ready).toBe(true);
    mockState.rowsLoading = true;
    rerender({});
    expect(result.current.ready).toBe(true);
  });
});
