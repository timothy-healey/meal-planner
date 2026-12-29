import { findFood } from '../../../lib/nutrition/findFood';
import { toGrams } from '../../../lib/nutrition/grams';
import { estimateNutrition } from '../../../lib/nutrition/estimate';
import { parseIngredientLine } from '../../../lib/import/draft/ingredientLine';

const grams = (line: string) => {
  const { item, amount } = parseIngredientLine(line);
  const food = findFood(item);
  return food && toGrams(amount, food, item);
};
const estimate = (lines: string[], serves = 1) => estimateNutrition(lines.map((l) => parseIngredientLine(l)), serves);

describe('findFood', () => {
  it.each([
    ['Chicken breast fillets, diced', 'chicken breast'],
    ['garlic cloves', 'garlic'],
    ['garlic powder', 'garlic powder'],
    ['peanut butter', 'peanut butter'],
    ['butter beans', 'cannellini bean'],
    ['Shredded mozzarella cheese', 'mozzarella'],
    ['Black or borlotti beans', 'black bean'],
    ['Cherry tomatoes, halved', 'cherry tomato'],
    ['Jalapeño', 'chilli'],
    ['Tortillas', 'tortilla'],
    ['Hi-Fibre White Block Loaf', 'bread'],
    ['Unsweetened almond or cashew milk', 'almond milk'],
    ['Lemon or lime juice', 'lemon juice'],
    ['Greek yogurt or sour cream', 'greek yoghurt'],
    ['High-protein yoghurt', 'light greek yoghurt'],
    ['Low-fat Greek yoghurt', 'light greek yoghurt'],
    ['Greek yoghurt, 0% fat', 'light greek yoghurt'],
    ['Cooked basmati rice', 'cooked rice'],
    ['Basmati rice', 'rice'],
    ['Extra-lean beef mince (5% fat)', 'light beef mince'],
  ])('%s is %s', (item, name) => expect(findFood(item)?.name).toBe(name));

  it("doesn't guess at a food it doesn't know", () => {
    expect(findFood('dragonfruit')).toBeNull();
    expect(findFood('butternut')?.name).not.toBe('butter');
  });
});

describe('toGrams', () => {
  it.each([
    ['500 g chicken breast', 500],
    ['1.2 kg beef chuck', 1200],
    ['1 cup plain flour', 127],
    ['2 tbsp olive oil', 27],
    ['3 cloves garlic', 12],
    ['2 eggs', 100],
    ['8 lettuce leaves', 120],
    ['2 lemon wedges', 20],
    ['2 large carrots', 208],
    ['2 large eggs', 100],
    ['1 can chickpeas', 240],
    ['1 (400 g) tin chickpeas, drained', 240],
  ])('%s weighs about %d g', (line, g) => expect(Math.round(grams(line) as number)).toBe(g));

  it("is null when the amount can't be weighed", () => {
    expect(toGrams({ kind: 'custom', value: 2, unit: 'boxes' }, findFood('rice')!)).toBeNull();
    expect(toGrams({ kind: 'note', text: 'to serve' }, findFood('rice')!)).toBeNull();
  });
});

describe('estimateNutrition', () => {
  it('adds up the ingredients and divides by serves', () => {
    const { perServe } = estimate(['200 g chicken breast', '100 g rice'], 2);
    expect(perServe!.cal).toBeGreaterThan(255);
    expect(perServe!.cal).toBeLessThan(280);
    expect(perServe!.protein_g).toBeGreaterThan(24);
  });

  it('gives no number when a main ingredient is not known', () => {
    expect(estimate(['200 g dragonfruit', '100 g rice'])).toEqual({ perServe: null, unknown: ['dragonfruit'], leftOut: [] });
  });

  it('gives no number when a main ingredient has no amount', () => {
    const e = estimateNutrition([{ item: 'Beef mince', amount: { kind: 'note', text: 'amount unknown' } }], 2);
    expect(e.perServe).toBeNull();
    expect(e.unknown).toEqual(['Beef mince']);
  });

  it('leaves out things added to serve and says so', () => {
    const e = estimateNutrition([
      ...['200 g chicken breast'].map((l) => parseIngredientLine(l)),
      { item: 'Rice', amount: { kind: 'note', text: 'to serve' } },
    ], 1);
    expect(e.perServe).not.toBeNull();
    expect(e.leftOut).toEqual(['Rice']);
  });

  it("doesn't mention salt, herbs or a few spring onions", () => {
    const e = estimateNutrition([
      parseIngredientLine('200 g chicken breast'), parseIngredientLine('1 tsp salt'),
      { item: 'Spring onion', amount: { kind: 'note', text: 'to serve' } },
    ], 1);
    expect(e).toMatchObject({ unknown: [], leftOut: [] });
  });

  it('ignores a grind of pepper or a bay leaf, however it is measured', () => {
    const e = estimate(['200 g chicken breast', '3 grinds black pepper', '2 bay leaves', '1 star anise']);
    expect(e).toMatchObject({ unknown: [], leftOut: [] });
  });

  it('treats a side with no amount as extra, but not the meat', () => {
    expect(estimate(['200 g chicken breast', 'Basmati rice'])).toMatchObject({ unknown: [], leftOut: ['Basmati rice'] });
    expect(estimate(['100 g rice', 'Chicken breast'])).toMatchObject({ perServe: null, unknown: ['Chicken breast'] });
  });

  it('gives no number without serves or ingredients', () => {
    expect(estimate(['200 g rice'], 0).perServe).toBeNull();
    expect(estimate([], 2).perServe).toBeNull();
    expect(estimate(['1 tsp salt'], 2).perServe).toBeNull();
  });
});
