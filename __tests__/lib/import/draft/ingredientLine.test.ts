import { parseAmount, parseIngredientLine } from '../../../../lib/import/draft/ingredientLine';

const g = (value: number) => ({ kind: 'measured', value, unit: 'g' });
const mL = (value: number) => ({ kind: 'measured', value, unit: 'mL' });
const unit = (value: number) => ({ kind: 'measured', value, unit: 'unit' });
const custom = (value: number, u: string) => ({ kind: 'custom', value, unit: u });
const note = (text: string) => ({ kind: 'note', text });

describe('parseIngredientLine', () => {
  it.each([
    ['50g unsalted butter, cold and cubed', g(50), 'unsalted butter, cold and cubed'],
    ['100 ml milk', mL(100), 'milk'],
    ['1 tablespoon raspberry jam', mL(15), 'raspberry jam'],
    ['1 tbs cocoa', mL(15), 'cocoa'],
    ['2 teaspoons vanilla', mL(10), 'vanilla'],
    ['1/2 cup chicken broth', mL(120), 'chicken broth'],
    ['½  cup finely chopped pineapple', mL(120), 'finely chopped pineapple'],
    ['1½ cups milk', mL(360), 'milk'],
    ['8 oz linguine pasta', g(226.8), 'linguine pasta'],
    ['3 eggs', unit(3), 'eggs'],
    ['6 pre-cut tasty cheese slices', unit(6), 'pre-cut tasty cheese slices'],
    ['1/2 lemon, rind finely grated', unit(0.5), 'lemon, rind finely grated'],
    ['3 slices of white loaf, toasted', custom(3, 'slices'), 'white loaf, toasted'],
    ['3 cloves garlic', custom(3, 'cloves'), 'garlic'],
    ['• 60g pasta', g(60), 'pasta'],
  ])('splits the amount from the name: %s', (line, amount, item) => {
    const got = parseIngredientLine(line);
    expect(got).toEqual({ item, amount, source: line });
  });

  it('multiplies out a counted pack', () => {
    expect(parseIngredientLine('1 x 400g tin black beans, drained')).toMatchObject({ item: 'black beans, drained', amount: g(400) });
    expect(parseIngredientLine('2 x 400g tins chickpeas')).toMatchObject({ item: 'chickpeas', amount: g(800) });
  });

  it('drops a second measure given in brackets', () => {
    expect(parseIngredientLine('130g (1/2 cup) Ricotta')).toMatchObject({ item: 'Ricotta', amount: g(130) });
  });

  it.each([
    ['a pinch of salt', 'salt', 'a pinch'],
    ['Handful of basil', 'basil', 'Handful'],
    ['Salt to taste', 'Salt', 'to taste'],
    ['Fresh basil, to serve', 'Fresh basil', 'to serve'],
    ['Grated Parmesan cheese for serving', 'Grated Parmesan cheese', 'for serving'],
  ])('keeps a loose amount as a note: %s', (line, item, text) => {
    expect(parseIngredientLine(line)).toEqual({ item, amount: note(text), source: line });
  });

  it('names the part of a fruit that is used', () => {
    expect(parseIngredientLine('Zest of 1 lemon')).toMatchObject({ item: 'lemon zest', amount: unit(1) });
  });

  it('asks about an ingredient with no amount', () => {
    expect(parseIngredientLine('Lunch box rolls')).toMatchObject({ item: 'Lunch box rolls', amount: note(''), check: 'No amount given' });
  });

  it('does not ask for an amount of something too small to count', () => {
    expect(parseIngredientLine('Olive oil spray').check).toBeUndefined();
  });

  it('uses the lower end of a range and asks', () => {
    expect(parseIngredientLine('2-3 carrots')).toMatchObject({ item: 'carrots', amount: unit(2), check: 'Recipe says 2-3' });
  });

  it('asks when one line holds two amounts', () => {
    expect(parseIngredientLine('1 large egg and 1 yolk')).toMatchObject({ amount: unit(1), check: 'May be two ingredients' });
  });

  it.each([
    ['1 ib large shrimp', g(453.6), 'large shrimp'],
    ['2 tosp olive oil', mL(30), 'olive oil'],
  ])('repairs a misread unit and asks: %s', (line, amount, item) => {
    expect(parseIngredientLine(line)).toMatchObject({ amount, item, check: 'Unit was hard to read' });
  });
});

describe('amounts typed by hand', () => {
  it.each([
    ['½ cup', mL(120)], ['2 tablespoons', mL(30)], ['3 cloves', custom(3, 'cloves')],
    ['2 small', custom(2, 'small')], ['3', unit(3)], ['to taste', note('to taste')], ['', note('')], ['30 mL', mL(30)],
  ])('reads %s', (text, amount) => expect(parseAmount(text)).toEqual(amount));

  it('uses the tablespoon size it is given', () => {
    expect(parseIngredientLine('2 tbsp oil', 20).amount).toEqual(mL(40));
  });
});

describe('lines found on real recipe sites', () => {
  it.each([
    ['2 (15-ounce) cans tomato sauce', g(850.5), 'tomato sauce'],
    ['1 (400 g) tin chickpeas, drained', g(400), 'chickpeas, drained'],
    ['3 15-ounce cans white beans', g(1275.75), 'white beans'],
    ['15 ounce can refried beans', g(425.25), 'refried beans'],
    ['1 (12-ounce) bag frozen cauliflower', g(340.2), 'frozen cauliflower'],
    ['2 quarts (8 cups) water', mL(1920), 'water'],
    ['2 scoops (60g) protein powder', custom(2, 'scoops'), 'protein powder'],
    ['1 pack instant noodles', custom(1, 'pack'), 'instant noodles'],
    ['Juice of ½ lemon', unit(0.5), 'lemon juice'],
    ['3 carrots, diced ¼ inch', unit(3), 'carrots, diced 1/4 inch'],
    ['Generous pinch salt', note('Generous pinch'), 'salt'],
    ['Couple gherkin slices', note('Couple'), 'gherkin slices'],
    ['Sprinkling chilli', note('Sprinkling'), 'chilli'],
    ['Squeeze lemon juice', note('Squeeze'), 'lemon juice'],
  ])('reads %s', (line, amount, item) => {
    const got = parseIngredientLine(line);
    expect(got).toEqual({ item, amount, source: line });
  });

  it('keeps the count when each piece has a range of sizes', () => {
    expect(parseIngredientLine('4 (5-6 ounce) salmon fillets')).toMatchObject({ amount: unit(4), item: 'salmon fillets' });
  });
});
