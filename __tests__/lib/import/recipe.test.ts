import { toRecipeRow, carryItemNames, type RecipeInput } from '../../../lib/import/recipe';

const base: RecipeInput = {
  id: 'r1', title: 'T', meal_type: 'dinner', servings: 2, calories_per_serve: 1,
  protein_per_serve_g: 1, cook_method: 'pan', prep_minutes: 1, cook_minutes: 1,
  ingredients: [], method_steps: ['a'],
} as any;

const ingOf = (row: ReturnType<typeof toRecipeRow>) => JSON.parse(row.ingredients_json);

describe('toRecipeRow', () => {
  it('keeps item_name and product_id, trims item_name, drops empty', () => {
    const row = toRecipeRow({ ...base, ingredients: [
      { item: 'a', amount: { qty: 1, unit: 'g' } as any, item_name: '  Flour ', product_id: 'p1' },
      { item: 'b', amount: { qty: 1, unit: 'g' } as any, item_name: '   ' },
    ] }, 'now');
    const ings = ingOf(row);
    expect(ings[0].item_name).toBe('Flour');
    expect(ings[0].product_id).toBe('p1');
    expect('item_name' in ings[1]).toBe(false);
  });

  it('parses a string amount', () => {
    const row = toRecipeRow({ ...base, ingredients: [{ item: 'a', amount: '200g' }] }, 'now');
    expect(ingOf(row)[0].amount).toEqual(expect.objectContaining({ unit: 'g' }));
  });

  it('passes provenance and notes through, image columns null', () => {
    const row = toRecipeRow({ ...base, source_url: 'u', creator: 'c', completeness: 'full', notes: 'n' }, 'now');
    expect(row).toMatchObject({
      source_url: 'u', creator: 'c', completeness: 'full', notes: 'n',
      source: 'imported', is_favourite: 0, created_at: 'now',
      image_file: null, image_source: null, image_url: null,
    });
  });

  it('defaults missing provenance and notes to null; accepts no image_slug', () => {
    const row = toRecipeRow(base, 'now');
    expect(row).toMatchObject({ source_url: null, creator: null, completeness: null, notes: null });
  });
});

describe('carryItemNames', () => {
  it('copies by trimmed item and leaves incoming item_name alone', () => {
    const amount = { qty: 1, unit: 'g' } as any;
    const out = carryItemNames(
      [{ item: 'flour', amount }, { item: 'salt', amount, item_name: 'Sea salt' }, { item: 'x', amount }],
      [{ item: ' flour ', amount, item_name: 'Flour' }, { item: 'salt', amount, item_name: 'Salt' }],
    );
    expect(out[0].item_name).toBe('Flour');
    expect(out[1].item_name).toBe('Sea salt');
    expect(out[2].item_name).toBeUndefined();
  });
});
