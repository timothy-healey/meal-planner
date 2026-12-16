import type { Ingredient } from '../../meal_plan.types';
import { ItemKey, type ProductItemName } from '../catalog/itemKey';

/** Things everyone has; sharing them says nothing about a smaller shop. */
export const PANTRY_STAPLE_KEYS: ReadonlySet<ItemKey> = new Set(
  ['water', 'salt', 'pepper', 'black pepper', 'oil', 'olive oil', 'cooking spray'].map(ItemKey.fromName),
);

export interface SharedItems {
  count: number;
  names: string[];
}

/** Item keys across the given recipes' ingredients, pantry staples excluded. */
export function planItemKeys(
  recipes: { ingredients: Ingredient[] }[],
  productItemName: ProductItemName,
): Set<ItemKey> {
  const keys = new Set<ItemKey>();
  for (const r of recipes) {
    for (const ing of r.ingredients) {
      const key = ItemKey.fromIngredient(ing, productItemName);
      if (!PANTRY_STAPLE_KEYS.has(key)) keys.add(key);
    }
  }
  return keys;
}

/** Distinct non-staple items of the candidate that the plan already buys. */
export function sharedItems(
  candidate: { ingredients: Ingredient[] },
  planKeys: Set<ItemKey>,
  productItemName: ProductItemName,
): SharedItems {
  const seen = new Set<ItemKey>();
  const names: string[] = [];
  for (const ing of candidate.ingredients) {
    const key = ItemKey.fromIngredient(ing, productItemName);
    if (PANTRY_STAPLE_KEYS.has(key) || !planKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    names.push((ItemKey.genericName(ing, productItemName) ?? ing.item).toLowerCase());
  }
  return { count: names.length, names };
}
