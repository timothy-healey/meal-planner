import { ItemKey, type ProductItemName } from '../../../lib/catalog/itemKey';
import type { Amount } from '../../../meal_plan.types';

const any: Amount = { kind: 'note', text: 'x' };
const unknown: ProductItemName = () => null;

describe('ItemKey', () => {
  it('falls back to the normalised name when nothing gives a generic name', () => {
    expect(ItemKey.fromIngredient({ item: 'Beef mince (lean)', amount: any }, unknown))
      .toBe('name:beef mince');
  });

  it('builds a name key directly', () => {
    expect(ItemKey.fromName('Baby cos lettuce, shredded')).toBe('name:baby cos lettuce');
  });

  it('two ingredients naming the same item collapse to one key', () => {
    const a = ItemKey.fromIngredient({ item: 'Broccoli (for roast veg)', amount: any }, unknown);
    const b = ItemKey.fromIngredient({ item: 'Broccoli, florets', amount: any }, unknown);
    expect(a).toBe(b);
  });

  it('round-trips through parse', () => {
    const k = ItemKey.fromName('Beef mince');
    expect(ItemKey.parse(String(k))).toBe(k);
  });

  describe('genericName', () => {
    const thigh = {
      item: 'Chicken thigh fillets, cubed', amount: any,
      item_name: 'chicken thigh', product_id: 'p1',
    };

    it("prefers the linked product's item_name", () => {
      const lookup: ProductItemName = (id) => (id === 'p1' ? 'Chicken breast' : null);
      expect(ItemKey.genericName(thigh, lookup)).toBe('Chicken breast');
    });

    it("falls back to the ingredient's item_name when the product is unknown", () => {
      expect(ItemKey.genericName(thigh, unknown)).toBe('chicken thigh');
    });

    it('treats a blank product item_name as absent', () => {
      expect(ItemKey.genericName(thigh, () => '   ')).toBe('chicken thigh');
    });

    it('treats a blank ingredient item_name as absent', () => {
      expect(ItemKey.genericName({ ...thigh, item_name: '  ' }, () => '   ')).toBeNull();
    });

    it('trims the result', () => {
      expect(ItemKey.genericName(thigh, () => '  Chicken breast ')).toBe('Chicken breast');
    });

    it('is null for an untagged ingredient with no item_name', () => {
      expect(ItemKey.genericName({ item: 'Onion', amount: any }, unknown)).toBeNull();
    });
  });

  it('keys a tagged and an untagged chicken breast the same', () => {
    const lookup: ProductItemName = (id) => (id === 'p1' ? 'Chicken breast' : null);
    const tagged = ItemKey.fromIngredient(
      { item: 'Coles chicken breast fillets', amount: any, product_id: 'p1' }, lookup);
    const untagged = ItemKey.fromIngredient(
      { item: 'Chicken breast, diced', amount: any }, lookup);
    expect(tagged).toBe('name:chicken breast');
    expect(untagged).toBe('name:chicken breast');
  });

  it('keys two different products with the same item_name the same', () => {
    const lookup: ProductItemName = () => 'Greek yoghurt';
    const a = ItemKey.fromIngredient({ item: 'Chobani plain', amount: any, product_id: 'p1' }, lookup);
    const b = ItemKey.fromIngredient({ item: 'Farmers Union', amount: any, product_id: 'p2' }, lookup);
    expect(a).toBe(b);
  });

  it('does not collapse every product with a blank item_name into one line', () => {
    const lookup: ProductItemName = () => ' ';
    const a = ItemKey.fromIngredient({ item: 'Rice', amount: any, product_id: 'p1' }, lookup);
    const b = ItemKey.fromIngredient({ item: 'Tuna', amount: any, product_id: 'p2' }, lookup);
    expect(a).toBe('name:rice');
    expect(b).toBe('name:tuna');
  });
});
