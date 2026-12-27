import { buildClaudeContext } from '../../lib/exportContext';
import { validateRecipeLibrary } from '../../lib/import/validateLibrary';

describe('buildClaudeContext', () => {
  const mockDb = {
    getFirstAsync: jest.fn(),
    getAllAsync: jest.fn(),
  };

  /** getAllAsync answers by table: purchases, products, recipes. */
  function seed(purchases: unknown[], extra: { products?: unknown[]; recipes?: unknown[] } = {}) {
    mockDb.getAllAsync.mockImplementation((sql: string) => {
      if (sql.includes('FROM purchase_history')) return Promise.resolve(purchases);
      if (sql.includes('FROM products')) return Promise.resolve(extra.products ?? []);
      if (sql.includes('FROM recipes')) return Promise.resolve(extra.recipes ?? []);
      return Promise.resolve([]);
    });
  }

  beforeEach(() => {
    mockDb.getFirstAsync.mockReset();
    mockDb.getAllAsync.mockReset();
    mockDb.getFirstAsync.mockImplementation((sql: string) => {
      if (sql.includes('weekly_plans')) {
        return Promise.resolve({ week_starting: '2026-05-18' });
      }
      return Promise.resolve(null);
    });
  });

  it('returns valid JSON with correct shape when no purchases', async () => {
    seed([]);
    const result = await buildClaudeContext(mockDb as any, 'plan-1');
    const parsed = JSON.parse(result);
    expect(parsed.purchases).toEqual([]);
    expect(parsed.week_starting).toBe('2026-05-18');
    expect(typeof parsed.generated_at).toBe('string');
  });

  it('resolves nutrition from barcode_nutrition for purchases with a barcode', async () => {
    seed([{
      item_name: 'oat milk', brand: 'Vitasoy', product_name: 'Oat Milk Barista',
      product_id: 'prod-1',
      store: 'Coles', qty_amount: 1000, qty_unit: 'mL', price: 2.80,
      is_sale: 0, barcode: '9310123456789',
    }]);
    mockDb.getFirstAsync.mockImplementation((sql: string) => {
      if (sql.includes('weekly_plans')) return Promise.resolve({ week_starting: '2026-05-18' });
      if (sql.includes('barcode_nutrition')) return Promise.resolve({
        cal_per_100g: 45, protein_per_100g: 1, carbs_per_100g: 4.5, fat_per_100g: 1.5,
      });
      return Promise.resolve(null);
    });
    const result = await buildClaudeContext(mockDb as any, 'plan-1');
    const parsed = JSON.parse(result);
    expect(parsed.purchases[0].nutrition.calories).toBe(45);
    expect(parsed.purchases[0].nutrition_basis).toBe('per_100g');
    expect(parsed.purchases[0].barcode).toBe('9310123456789');
  });

  it('falls back to products lookup via product_id when no barcode', async () => {
    seed([{
      item_name: 'chicken breast', brand: 'Lilydale', product_name: 'Free Range',
      product_id: 'prod-1',
      store: 'Coles', qty_amount: 500, qty_unit: 'g', price: 12.50,
      is_sale: 0, barcode: null,
    }]);
    mockDb.getFirstAsync.mockImplementation((sql: string) => {
      if (sql.includes('weekly_plans')) return Promise.resolve({ week_starting: '2026-05-18' });
      if (sql.includes('FROM products')) return Promise.resolve({
        basis: 'per_100g', cal_per_basis: 165, protein_per_basis: 31,
        carbs_per_basis: 0, fat_per_basis: 3.6,
      });
      return Promise.resolve(null);
    });
    const result = await buildClaudeContext(mockDb as any, 'plan-1');
    const parsed = JSON.parse(result);
    expect(parsed.purchases[0].nutrition.calories).toBe(165);
    expect(parsed.purchases[0].nutrition_basis).toBe('per_100g');
  });

  it('omits nutrition key when no match found for a purchase', async () => {
    seed([{
      item_name: 'mystery herb', brand: null, product_name: null, product_id: null,
      store: 'Coles', qty_amount: null, qty_unit: null, price: 1.00,
      is_sale: 0, barcode: null,
    }]);
    const result = await buildClaudeContext(mockDb as any, 'plan-1');
    const parsed = JSON.parse(result);
    expect(parsed.purchases[0].nutrition).toBeUndefined();
    expect(parsed.purchases[0].item).toBe('mystery herb');
  });

  it('includes product_id on each purchase entry (string when set, null when not)', async () => {
    seed([
      {
        item_name: 'chicken breast', brand: 'Lilydale', product_name: 'Free Range',
        product_id: 'prod-123',
        store: 'Coles', qty_amount: 500, qty_unit: 'g', price: 12.50,
        is_sale: 0, barcode: null,
      },
      {
        item_name: 'mystery herb', brand: null, product_name: null, product_id: null,
        store: 'Coles', qty_amount: null, qty_unit: null, price: 1.00,
        is_sale: 0, barcode: null,
      },
    ]);
    const result = await buildClaudeContext(mockDb as any, 'plan-1');
    const parsed = JSON.parse(result);
    expect(parsed.purchases[0].product_id).toBe('prod-123');
    expect(parsed.purchases[1].product_id).toBeNull();
  });

  it('only exports confirmed purchases', async () => {
    seed([]);
    await buildClaudeContext(mockDb as any, 'plan-1');
    const sqls = mockDb.getAllAsync.mock.calls.map((c: any[]) => c[0] as string);
    expect(sqls.some(s => /status = 'confirmed'/.test(s))).toBe(true);
  });

  const recipeRow = (over: Record<string, unknown> = {}) => ({
    id: 'chicken_wrap', title: 'Chicken wrap', meal_type: 'lunch', servings: 2,
    calories_per_serve: 450, protein_per_serve_g: 38, cook_method: 'pan',
    prep_minutes: 10, cook_minutes: 15,
    ingredients_json: JSON.stringify([
      { item: 'Chicken breast', amount: { kind: 'measured', value: 400, unit: 'g' }, item_name: 'Chicken breast' },
      { item: 'Salt', amount: { kind: 'note', text: 'to taste' } },
    ]),
    method_steps_json: JSON.stringify(['Prep: slice the chicken.', 'Cook.']),
    is_favourite: 1, source: 'imported', notes: 'Estimated serves.',
    created_at: '2026-12-01T00:00:00Z', source_url: 'https://example.com/reel',
    creator: 'hermanathome', completeness: 'amounts_estimated',
    image_file: 'chicken_wrap.jpg', image_source: 'imported', image_url: 'https://cdn/x.jpg',
    ...over,
  });

  it('item_names merges ingredient and product names once each, by the catalog rule', async () => {
    seed([], {
      products: [{ item_name: 'chicken breast' }, { item_name: 'Spring onion' }, { item_name: '  ' }],
      recipes: [
        recipeRow(),
        recipeRow({
          id: 'stir_fry',
          ingredients_json: JSON.stringify([
            { item: 'Chicken', amount: { kind: 'note', text: 'x' }, item_name: 'chicken breast (skinless)' },
            { item: 'Rice', amount: { kind: 'note', text: 'x' }, item_name: ' rice ' },
            { item: 'Salt', amount: { kind: 'note', text: 'x' } },
          ]),
        }),
      ],
    });
    const parsed = JSON.parse(await buildClaudeContext(mockDb as any, 'plan-1'));
    expect(parsed.item_names).toEqual(['Chicken breast', 'rice', 'Spring onion']);
  });

  it('recipes carry the whole library without images, favourites or bookkeeping', async () => {
    seed([], { recipes: [recipeRow(), recipeRow({ id: 'toast', completeness: null, notes: null,
      source_url: null, creator: null, ingredients_json: '[]' })] });
    const parsed = JSON.parse(await buildClaudeContext(mockDb as any, 'plan-1'));
    const first = parsed.recipes[0];
    expect(first.ingredients[0].item_name).toBe('Chicken breast');
    expect(first).toMatchObject({
      notes: 'Estimated serves.', creator: 'hermanathome', completeness: 'amounts_estimated',
      source_url: 'https://example.com/reel', method_steps: ['Prep: slice the chicken.', 'Cook.'],
    });
    for (const key of ['image_file', 'image_source', 'image_url', 'is_favourite', 'created_at', 'source']) {
      expect(first).not.toHaveProperty(key);
    }
    expect(parsed.recipes[1]).not.toHaveProperty('completeness');
    expect(parsed.recipes[1]).not.toHaveProperty('notes');
    const wrapped = { schema_version: 'recipes-1.0', kind: 'recipe_library', recipes: parsed.recipes };
    expect(() => validateRecipeLibrary(wrapped)).not.toThrow();
  });

  it('keeps purchases unchanged alongside the library', async () => {
    seed([{
      item_name: 'oat milk', brand: null, product_name: null, product_id: null,
      store: 'Coles', qty_amount: null, qty_unit: null, price: 2, is_sale: 0, barcode: null,
    }], { recipes: [recipeRow()] });
    const parsed = JSON.parse(await buildClaudeContext(mockDb as any, 'plan-1'));
    expect(parsed.purchases).toHaveLength(1);
    expect(parsed.purchases[0].item).toBe('oat milk');
  });
});
