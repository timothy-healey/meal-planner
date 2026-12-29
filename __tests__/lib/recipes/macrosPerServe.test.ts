import { macrosPerServe } from '../../../lib/recipes/macrosPerServe';
import { rollupMacros } from '../../../lib/rollupMacros';
import type { ProductRow } from '../../../types/db';
import type { Ingredient } from '../../../meal_plan.types';

const beef = {
  id: 'p1', basis: '100g', cal_per_basis: 200, protein_per_basis: 20, carbs_per_basis: 5, fat_per_basis: 10,
} as unknown as ProductRow;
const tagged = { item: 'Beef', amount: { value: 400, unit: 'g' }, product_id: 'p1' } as unknown as Ingredient;
const plain = { item: 'Onion', amount: { value: 1, unit: 'whole' } } as unknown as Ingredient;
const recipe = (ingredients: Ingredient[]) => ({
  ingredients, servings: 4, calories_per_serve: 660, protein_per_serve_g: 34,
});

describe('macrosPerServe', () => {
  it("uses the recipe's own numbers when no ingredient has nutrition", () => {
    expect(macrosPerServe(recipe([plain]), new Map())).toEqual({
      cal: 660, protein_g: 34, carbs_g: null, fat_g: null,
    });
  });

  it('uses ingredient nutrition once they all have it, matching the recipe page', () => {
    const page = rollupMacros([tagged], { 0: beef }, 4)!.perServe;
    expect(macrosPerServe(recipe([tagged]), new Map([['p1', beef]]))).toEqual({
      cal: Math.round(page.cal), protein_g: Math.round(page.protein_g),
      carbs_g: Math.round(page.carbs_g), fat_g: Math.round(page.fat_g),
    });
  });

  it("keeps the recipe's own numbers until every ingredient has nutrition", () => {
    expect(macrosPerServe(recipe([tagged, plain]), new Map([['p1', beef]]))).toEqual({
      cal: 660, protein_g: 34, carbs_g: null, fat_g: null,
    });
  });

  it('uses the total when only salt is left blank', () => {
    const salt = { ...plain, item: 'Salt', amount: { kind: 'note' as const, text: 'to taste' } };
    expect(macrosPerServe(recipe([tagged, salt]), new Map([['p1', beef]])))
      .toEqual(macrosPerServe(recipe([tagged]), new Map([['p1', beef]])));
  });

  it('ignores a link to a product that is gone', () => {
    expect(macrosPerServe(recipe([tagged]), new Map()).cal).toBe(660);
  });

  describe('when the recipe gives no calories', () => {
    const chicken = { item: 'Chicken breast', amount: { kind: 'measured', value: 400, unit: 'g' } } as Ingredient;
    const blank = (ingredients: Ingredient[]) => ({ ...recipe(ingredients), calories_per_serve: 0, protein_per_serve_g: 0 });

    it('estimates them from the ingredients and says so', () => {
      expect(macrosPerServe(blank([chicken]), new Map())).toEqual({
        cal: 98, protein_g: 23, carbs_g: 0, fat_g: 1, estimated: true,
      });
    });

    it('keeps the protein the recipe gives', () => {
      expect(macrosPerServe({ ...blank([chicken]), protein_per_serve_g: 30 }, new Map()).protein_g).toBe(30);
    });

    it('stays at zero when it cannot be estimated', () => {
      const odd = { ...chicken, item: 'Dragonfruit' };
      expect(macrosPerServe(blank([odd]), new Map())).toEqual({ cal: 0, protein_g: 0, carbs_g: null, fat_g: null });
    });
  });
});
