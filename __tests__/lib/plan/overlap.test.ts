import { planItemKeys, sharedItems, PANTRY_STAPLE_KEYS } from '../../../lib/plan/overlap';
import { ItemKey } from '../../../lib/catalog/itemKey';
import type { Ingredient } from '../../../meal_plan.types';

const none = () => null;
const ing = (item: string, extra: Partial<Ingredient> = {}): Ingredient =>
  ({ item, amount: { type: 'unspecified' } as any, ...extra });

describe('overlap', () => {
  it('never counts pantry staples', () => {
    const keys = planItemKeys([{ ingredients: [ing('Salt'), ing('olive oil'), ing('egg')] }], none);
    expect(keys.has(ItemKey.fromName('salt'))).toBe(false);
    expect(PANTRY_STAPLE_KEYS.has(ItemKey.fromName('water'))).toBe(true);
    const r = sharedItems({ ingredients: [ing('salt'), ing('Olive Oil'), ing('egg')] }, new Set([...keys, ItemKey.fromName('salt')]), none);
    expect(r).toEqual({ count: 1, names: ['egg'] });
  });

  it('counts a repeated ingredient once', () => {
    const keys = planItemKeys([{ ingredients: [ing('egg')] }], none);
    expect(sharedItems({ ingredients: [ing('egg'), ing('Egg')] }, keys, none)).toEqual({ count: 1, names: ['egg'] });
  });

  it('matches a product-tagged plan ingredient to an untagged candidate by generic name', () => {
    const pin = (id: string) => (id === 'p1' ? 'Greek yoghurt' : null);
    const keys = planItemKeys([{ ingredients: [ing('Chobani 0%', { product_id: 'p1' })] }], pin);
    expect(sharedItems({ ingredients: [ing('greek yoghurt')] }, keys, pin))
      .toEqual({ count: 1, names: ['greek yoghurt'] });
  });

  it('uses the candidate generic name for display', () => {
    const keys = planItemKeys([{ ingredients: [ing('chicken breast')] }], none);
    const r = sharedItems({ ingredients: [ing('diced chook', { item_name: 'Chicken Breast' })] }, keys, none);
    expect(r.names).toEqual(['chicken breast']);
  });

  it('returns zero overlap', () => {
    const keys = planItemKeys([{ ingredients: [ing('egg')] }], none);
    expect(sharedItems({ ingredients: [ing('rice')] }, keys, none)).toEqual({ count: 0, names: [] });
  });
});
