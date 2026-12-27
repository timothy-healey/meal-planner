import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useRecipes } from '../../hooks/useRecipes';

const mockRecipeRow = {
  id: 'r1',
  title: 'Chicken Stir-fry',
  meal_type: 'dinner',
  servings: 3,
  calories_per_serve: 480,
  protein_per_serve_g: 38,
  cook_method: 'stir-fry',
  prep_minutes: 10,
  cook_minutes: 15,
  ingredients_json: JSON.stringify([{ item: 'Chicken', amount: { kind: 'measured', value: 500, unit: 'g' } }]),
  method_steps_json: JSON.stringify(['Brown the chicken.']),
  is_favourite: 0,
  source: 'imported',
  notes: null,
  created_at: '2026-05-24',
};

const mockReDerive = jest.fn();
jest.mock('../../lib/plan/reDeriveActivePlan', () => ({
  reDeriveActivePlan: (...a: unknown[]) => mockReDerive(...a),
}));

const mockStore = jest.fn();
const mockDelete = jest.fn();
jest.mock('../../lib/recipes/images', () => ({
  storeRecipeImage: (...a: unknown[]) => mockStore(...a),
  deleteRecipeImage: (...a: unknown[]) => mockDelete(...a),
}));

const mockBumpPlanVersion = jest.fn();
const mockDb = {
  getAllAsync: jest.fn(),
  getFirstAsync: jest.fn(),
  runAsync: jest.fn().mockResolvedValue(undefined),
};

jest.mock('../../providers/DatabaseProvider', () => ({
  useDb: () => mockDb,
  usePlanVersion: () => ({ planVersion: 0, bumpPlanVersion: mockBumpPlanVersion }),
}));

describe('useRecipes', () => {
  beforeEach(() => {
    mockDb.getAllAsync.mockReset().mockResolvedValue([mockRecipeRow]);
    mockDb.runAsync.mockReset().mockResolvedValue(undefined);
    mockBumpPlanVersion.mockReset();
  });

  it('exposes parsed recipes including the notes field', async () => {
    const { result } = renderHook(() => useRecipes());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.recipes[0].notes).toBeNull();
  });

  it('updateNotes issues UPDATE with the provided id and value', async () => {
    const { result } = renderHook(() => useRecipes());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.updateNotes('r1', 'sauce too thin'); });

    expect(mockDb.runAsync).toHaveBeenCalledWith(
      'UPDATE recipes SET notes = ? WHERE id = ?',
      ['sauce too thin', 'r1'],
    );
  });

  it('updateNotes accepts null to clear the field', async () => {
    const { result } = renderHook(() => useRecipes());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.updateNotes('r1', null); });

    expect(mockDb.runAsync).toHaveBeenCalledWith(
      'UPDATE recipes SET notes = ? WHERE id = ?',
      [null, 'r1'],
    );
  });

  it('updateNotes calls bumpPlanVersion after the write to invalidate the cache', async () => {
    const { result } = renderHook(() => useRecipes());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => { await result.current.updateNotes('r1', 'note'); });

    expect(mockBumpPlanVersion).toHaveBeenCalledTimes(1);
  });
});

describe('useRecipes.updateServings', () => {
  beforeEach(() => {
    mockDb.getAllAsync.mockReset().mockResolvedValue([mockRecipeRow]);
    mockDb.runAsync.mockReset().mockResolvedValue(undefined);
    mockDb.getFirstAsync.mockReset().mockResolvedValue({
      servings: 3, calories_per_serve: 480, protein_per_serve_g: 38,
    });
    mockBumpPlanVersion.mockReset();
  });

  async function mounted() {
    const { result } = renderHook(() => useRecipes());
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result;
  }

  it('rescales the stored per-serve columns so the same pot is re-divided', async () => {
    const result = await mounted();
    await act(async () => { await result.current.updateServings('r1', 6); });

    // 3 serves × 480 kcal = 1440 total; over 6 serves that is 240.
    expect(mockDb.runAsync).toHaveBeenCalledWith(
      'UPDATE recipes SET servings = ?, calories_per_serve = ?, protein_per_serve_g = ? WHERE id = ?',
      [6, 240, 19, 'r1'],
    );
  });

  it('rounds the rescaled columns to integers', async () => {
    const result = await mounted();
    await act(async () => { await result.current.updateServings('r1', 4); });

    // 480 × 3/4 = 360; 38 × 3/4 = 28.5 → 29
    expect(mockDb.runAsync).toHaveBeenCalledWith(
      expect.any(String),
      [4, 360, 29, 'r1'],
    );
  });

  it('clamps to a minimum of one serve', async () => {
    const result = await mounted();
    await act(async () => { await result.current.updateServings('r1', 0); });

    expect(mockDb.runAsync).toHaveBeenCalledWith(
      expect.any(String),
      [1, 1440, 114, 'r1'],
    );
  });

  it('bumps the plan version so the screen re-reads the recipe', async () => {
    const result = await mounted();
    await act(async () => { await result.current.updateServings('r1', 6); });

    expect(mockBumpPlanVersion).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when the serves count is unchanged', async () => {
    const result = await mounted();
    await act(async () => { await result.current.updateServings('r1', 3); });

    expect(mockDb.runAsync).not.toHaveBeenCalled();
    expect(mockBumpPlanVersion).not.toHaveBeenCalled();
  });

  it('is a no-op when the recipe does not exist', async () => {
    mockDb.getFirstAsync.mockResolvedValue(null);
    const result = await mounted();
    await act(async () => { await result.current.updateServings('nope', 6); });

    expect(mockDb.runAsync).not.toHaveBeenCalled();
  });

  it('leaves the per-serve columns alone when the stored serves count is zero', async () => {
    mockDb.getFirstAsync.mockResolvedValue({
      servings: 0, calories_per_serve: 480, protein_per_serve_g: 38,
    });
    const result = await mounted();
    await act(async () => { await result.current.updateServings('r1', 4); });

    expect(mockDb.runAsync).toHaveBeenCalledWith(
      expect.any(String),
      [4, 480, 38, 'r1'],
    );
  });

  describe('pictures', () => {
    beforeEach(() => {
      mockStore.mockReset().mockResolvedValue('r1-new.jpg');
      mockDelete.mockReset().mockResolvedValue(undefined);
      mockDb.getFirstAsync.mockReset().mockResolvedValue({ image_file: 'r1-old.jpg' });
    });

    it('setImage stores the picture as the user\'s, deletes the old file and reloads', async () => {
      const { result } = renderHook(() => useRecipes());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => { await result.current.setImage('r1', 'file:///picked.jpg'); });

      expect(mockStore).toHaveBeenCalledWith('file:///picked.jpg', 'r1');
      const [sql, params] = mockDb.runAsync.mock.calls[0];
      expect(sql).toContain("image_source = 'user'");
      expect(params).toEqual(['r1-new.jpg', 'r1']);
      expect(mockDelete).toHaveBeenCalledWith('r1-old.jpg');
      expect(mockBumpPlanVersion).toHaveBeenCalled();
    });

    it('setImage keeps the old file when the write fails, and drops the new one', async () => {
      mockDb.runAsync.mockRejectedValue(new Error('db'));
      const { result } = renderHook(() => useRecipes());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        await expect(result.current.setImage('r1', 'file:///picked.jpg')).rejects.toThrow('db');
      });

      expect(mockDelete).toHaveBeenCalledWith('r1-new.jpg');
      expect(mockDelete).not.toHaveBeenCalledWith('r1-old.jpg');
      expect(mockBumpPlanVersion).not.toHaveBeenCalled();
    });

    it('removeImage clears the file, source and url, and deletes the file', async () => {
      const { result } = renderHook(() => useRecipes());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => { await result.current.removeImage('r1'); });

      expect(mockDb.runAsync).toHaveBeenCalledWith(
        'UPDATE recipes SET image_file = NULL, image_source = NULL, image_url = NULL WHERE id = ?',
        ['r1'],
      );
      expect(mockDelete).toHaveBeenCalledWith('r1-old.jpg');
      expect(mockBumpPlanVersion).toHaveBeenCalled();
    });
  });

  describe('deleteRecipe', () => {
    const sqlCalls = () => mockDb.runAsync.mock.calls.map((c) => String(c[0]).replace(/\s+/g, ' ').trim());

    beforeEach(() => {
      mockDb.getFirstAsync.mockReset().mockResolvedValue({ image_file: 'r1-old.jpg' });
      mockDelete.mockReset().mockResolvedValue(undefined);
      mockReDerive.mockReset().mockResolvedValue(undefined);
    });

    it('deletes the recipe, takes it out of the active plan only, and re-derives the list', async () => {
      const { result } = renderHook(() => useRecipes());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => { await result.current.deleteRecipe('r1'); });

      expect(sqlCalls()).toEqual([
        'BEGIN',
        'DELETE FROM plan_recipes WHERE recipe_id = ? AND plan_id IN (SELECT id FROM weekly_plans WHERE is_active = 1)',
        'DELETE FROM recipes WHERE id = ?',
        'COMMIT',
      ]);
      expect(mockReDerive).toHaveBeenCalledWith(mockDb);
      expect(mockDelete).toHaveBeenCalledWith('r1-old.jpg');
      expect(mockBumpPlanVersion).toHaveBeenCalled();
    });

    it('rolls back and keeps the photo when anything fails', async () => {
      mockReDerive.mockRejectedValue(new Error('db'));
      const { result } = renderHook(() => useRecipes());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        await expect(result.current.deleteRecipe('r1')).rejects.toThrow('db');
      });

      expect(sqlCalls()).toContain('ROLLBACK');
      expect(sqlCalls()).not.toContain('COMMIT');
      expect(mockDelete).not.toHaveBeenCalled();
      expect(mockBumpPlanVersion).not.toHaveBeenCalled();
    });

    it('still succeeds when only the photo file could not be deleted', async () => {
      mockDelete.mockRejectedValue(new Error('busy'));
      const { result } = renderHook(() => useRecipes());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => { await result.current.deleteRecipe('r1'); });

      expect(mockBumpPlanVersion).toHaveBeenCalled();
    });
  });
});
