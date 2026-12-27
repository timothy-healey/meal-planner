import { recipeProteins } from '../../../lib/recipes/proteins';

const of = (...items: string[]) => recipeProteins(items.map((item) => ({ item })));

describe('recipeProteins', () => {
  it.each([
    ['Chicken thigh', 'Chicken'], ['Beef mince', 'Beef'], ['Turkey mince', 'Turkey'],
    ['Pork belly', 'Pork'], ['Lamb shoulder', 'Lamb'], ['Smoked salmon', 'Seafood'], ['Prawns', 'Seafood'],
  ])('%s is %s', (item, protein) => expect(of(item)).toEqual([protein]));

  it('ignores stocks, sauces and lookalikes', () => {
    expect(of('Beef stock', 'Fish sauce', 'Chicken bone broth', 'Oyster mushroom', 'Minced garlic', 'Hamburger bun', 'Eggplant'))
      .toEqual(['Meat-free']);
  });

  it('lists every protein in a recipe, in chip order', () => {
    expect(of('Bacon', 'Beef chuck', 'Onion')).toEqual(['Beef', 'Pork']);
  });

  it('assumes pork for cured meat and beef for mince, unless the name says otherwise', () => {
    expect(of('Chorizo')).toEqual(['Pork']);
    expect(of('Mince')).toEqual(['Beef']);
    expect(of('Chicken sausage')).toEqual(['Chicken']);
    expect(of('Turkey bacon')).toEqual(['Turkey']);
    expect(of('Tuna steak')).toEqual(['Seafood']);
  });

  it('prefers the generic name over the ingredient text', () => {
    expect(recipeProteins([{ item: 'Coles RSPCA fillets', item_name: 'chicken breast' }])).toEqual(['Chicken']);
  });
});
