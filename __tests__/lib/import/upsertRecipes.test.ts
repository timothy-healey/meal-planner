import { upsertRecipes } from '../../../lib/import/upsertRecipes';
import type { RecipeRow } from '../../../types/db';

const mockDb = {
  getAllAsync: jest.fn(),
  runAsync: jest.fn().mockResolvedValue(undefined),
};

function row(id: string, ingredients: unknown[] = []): RecipeRow {
  return {
    id, title: 'T', meal_type: 'dinner', servings: 2, calories_per_serve: 1,
    protein_per_serve_g: 1, cook_method: 'pan', prep_minutes: 1, cook_minutes: 1,
    ingredients_json: JSON.stringify(ingredients), method_steps_json: '[]',
    is_favourite: 0, source: 'imported', notes: null, created_at: 'now',
    source_url: null, creator: null, completeness: null,
    image_file: null, image_source: null, image_url: null,
  } as RecipeRow;
}

describe('upsertRecipes', () => {
  beforeEach(() => {
    mockDb.getAllAsync.mockReset().mockResolvedValue([]);
    mockDb.runAsync.mockClear();
  });

  it('inserts a new id and reports it added', async () => {
    const res = await upsertRecipes(mockDb as any, [row('n1')]);
    expect(res).toEqual({ added: ['n1'], updated: [] });
    expect(String(mockDb.runAsync.mock.calls[0][0])).toContain('INSERT INTO recipes');
  });

  it('updates an existing id without touching protected columns', async () => {
    mockDb.getAllAsync.mockResolvedValue([{ id: 'e1', ingredients_json: '[]' }]);
    const res = await upsertRecipes(mockDb as any, [row('e1')]);
    expect(res).toEqual({ added: [], updated: ['e1'] });
    const sql = String(mockDb.runAsync.mock.calls[0][0]);
    expect(sql).toContain('UPDATE recipes');
    expect(sql).toContain('COALESCE(?, source_url)');
    expect(sql).toContain('COALESCE(?, creator)');
    expect(sql).toContain('COALESCE(?, completeness)');
    for (const col of ['is_favourite', 'notes', 'created_at', 'image_file', 'image_source', 'image_url']) {
      expect(sql).not.toContain(col);
    }
  });

  it('carries stored item_name onto incoming ingredients', async () => {
    const amount = { qty: 1, unit: 'g' };
    mockDb.getAllAsync.mockResolvedValue([
      { id: 'e1', ingredients_json: JSON.stringify([{ item: 'flour', amount, item_name: 'Flour' }]) },
    ]);
    await upsertRecipes(mockDb as any, [row('e1', [{ item: 'flour', amount }])]);
    const params = mockDb.runAsync.mock.calls[0][1] as unknown[];
    const written = params.find((p) => typeof p === 'string' && p.includes('item_name')) as string;
    expect(JSON.parse(written)[0].item_name).toBe('Flour');
  });

  it('a repeated new id updates the first copy: one insert, the last copy wins', async () => {
    const first = { ...row('n1'), title: 'First' };
    const second = { ...row('n1'), title: 'Second' };
    const res = await upsertRecipes(mockDb as any, [first, second]);
    expect(res).toEqual({ added: ['n1'], updated: ['n1'] });
    const calls = mockDb.runAsync.mock.calls;
    expect(calls.filter(([sql]) => String(sql).includes('INSERT INTO recipes'))).toHaveLength(1);
    expect(String(calls[1][0])).toContain('UPDATE recipes');
    expect(calls[1][1]).toContain('Second');
  });
});
