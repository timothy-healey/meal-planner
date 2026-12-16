import type { Ingredient } from '../../meal_plan.types';
import { normaliseItemName } from './normalise';

/**
 * Identity of "a thing you might buy": the normalised *generic name* —
 * the linked product's `item_name`, else the ingredient's own `item_name`,
 * else the ingredient's raw text. Two products both called "Greek yoghurt",
 * or a tagged and an untagged chicken breast, share one key and so one line.
 *
 * Branded so it can't be confused with an arbitrary string.
 *
 * Catalog owns this. Renaming, merging or deleting a product changes what a
 * key resolves to, so Catalog is responsible for invalidating anything derived
 * from it — rather than every consumer having to remember that it might.
 */
export type ItemKey = string & { readonly __brand: 'ItemKey' };

/** `products.item_name` for a product id, or null when there is no such product. */
export type ProductItemName = (productId: string) => string | null;

export const ItemKey = {
  /**
   * The ingredient's generic name, trimmed, or null if it has none.
   *
   * Whitespace-only names count as absent and fall through: a product saved
   * with a blank `item_name` must not pull every ingredient tagged with it —
   * or with any other blank-named product — into one line.
   */
  genericName(ing: Ingredient, productItemName: ProductItemName): string | null {
    const fromProduct = ing.product_id ? productItemName(ing.product_id)?.trim() : undefined;
    if (fromProduct) return fromProduct;
    const own = ing.item_name?.trim();
    return own || null;
  },

  fromIngredient(ing: Ingredient, productItemName: ProductItemName): ItemKey {
    return ItemKey.fromName(ItemKey.genericName(ing, productItemName) ?? ing.item);
  },

  fromName(name: string): ItemKey {
    return `name:${normaliseItemName(name)}` as ItemKey;
  },

  parse(s: string): ItemKey {
    return s as ItemKey;
  },
};
