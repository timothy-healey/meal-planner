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

describe('searchRecipes strictness', () => {
  const L = [
    { title: 'Arayes with garlic tahini sauce', ingredients: [{ item: 'Pita bread' }] },
    { title: 'High-protein beef lasagna', ingredients: [{ item: 'Mozzarella, grated' }, { item: 'Paprika' }] },
    { title: 'Slow cooker beef brisket pasta', ingredients: [{ item: 'Parmesan' }, { item: 'Brown onion' }] },
    { title: 'Chopped La Scala salad', ingredients: [{ item: 'Salami' }, { item: 'Artichoke hearts' }] },
  ];
  it('leaves out recipes that only share a few letters', () => {
    expect(searchRecipes(L, 'arayes').map((r) => r.title)).toEqual(['Arayes with garlic tahini sauce']);
  });
  it('still forgives a typo', () => {
    expect(searchRecipes(L, 'lasanga').map((r) => r.title)).toContain('High-protein beef lasagna');
    expect(searchRecipes(L, 'briskt').map((r) => r.title)).toContain('Slow cooker beef brisket pasta');
  });
});

it('finds recipes with every word, wherever each one is', () => {
  const L = [
    { title: 'Slow cooker beef brisket pasta', ingredients: [] },
    { title: 'Creamy pasta', ingredients: [{ item: 'Beef mince' }] },
    { title: 'Beef stew', ingredients: [{ item: 'Carrot' }] },
  ];
  expect(searchRecipes(L, 'beef pasta').map((r) => r.title).sort()).toEqual(['Creamy pasta', 'Slow cooker beef brisket pasta']);
});
