import { searchRecipes } from '../../../lib/recipes/search';

const R = [
  { title: 'Marry me chicken', ingredients: [{ item: 'chicken thighs' }] },
  { title: 'Egg bake bites', ingredients: [{ item: 'Cottage cheese 500g', item_name: 'cottage cheese' }] },
  { title: 'Porridge', ingredients: [{ item: 'oats' }] },
];

describe('searchRecipes', () => {
  it('finds by title', () => {
    expect(searchRecipes(R, 'chicken').map((r) => r.title)).toContain('Marry me chicken');
  });
  it('finds by ingredient item_name', () => {
    expect(searchRecipes(R, 'cottage').map((r) => r.title)).toEqual(['Egg bake bites']);
  });
  it('returns all in input order for a blank query', () => {
    expect(searchRecipes(R, '   ')).toEqual(R);
    expect(searchRecipes(R, '')).toBe(R);
  });
});
