import type { Ingredient, Amount } from '../../meal_plan.types';
import { ItemKey, type ProductItemName } from '../catalog/itemKey';
import { scaleAmount, aggregateAmounts } from './aggregate';
import { categoryOrder, type Category } from './categories';

export interface PlanRecipeEntry {
  sortOrder: number;
  targetServes: number;
  recipe: { id: string; servings: number; ingredients: Ingredient[] };
}

export interface DeriveLookups {
  categoryFor: (key: ItemKey, name: string) => Category;
  /** `products.item_name` for a product id, else null. Feeds the generic name. */
  productItemName: ProductItemName;
}

export interface PlannedLine {
  itemKey: ItemKey;
  name: string;
  qty: string;
  note: string | null;
  category: Category;
}

interface NameCandidate {
  raw: string;
  /** The ingredient's generic name, if it has one. */
  generic: string | null;
  /** Whether `generic` came from a linked product rather than the ingredient. */
  fromProduct: boolean;
  sortOrder: number;
  index: number;
}

interface Bucket {
  amounts: Amount[];
  names: NameCandidate[];
}

/**
 * Project a plan's recipes onto shopping lines.
 *
 * "Serves" here means *total serves to produce* — the opposite of the recipe
 * screen's stepper, which re-divides a fixed pot. Here the pot grows:
 * ingredients scale, per-serve macros don't.
 */
export function buildLines(
  entries: PlanRecipeEntry[],
  lookups: DeriveLookups,
): PlannedLine[] {
  const buckets = new Map<ItemKey, Bucket>();

  for (const { recipe, targetServes, sortOrder } of entries) {
    const target = Math.max(1, targetServes);
    const factor = recipe.servings > 0 ? target / recipe.servings : 1;

    recipe.ingredients.forEach((ing, index) => {
      const key = ItemKey.fromIngredient(ing, lookups.productItemName);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { amounts: [], names: [] };
        buckets.set(key, bucket);
      }
      bucket.amounts.push(scaleAmount(ing.amount, factor));
      const generic = ItemKey.genericName(ing, lookups.productItemName);
      const fromProduct =
        !!ing.product_id && !!lookups.productItemName(ing.product_id)?.trim();
      bucket.names.push({ raw: ing.item, generic, fromProduct, sortOrder, index });
    });
  }

  const lines: PlannedLine[] = [];

  for (const [key, bucket] of buckets) {
    const { qty, note } = aggregateAmounts(bucket.amounts);
    const fallbackName = shortestName(bucket.names);
    lines.push({
      itemKey: key,
      name: displayName(bucket.names) ?? fallbackName,
      qty,
      note,
      // Category keys off the item's own name, not the curated product name,
      // so a rename in Catalog can't silently move a line to a new aisle.
      category: lookups.categoryFor(key, fallbackName),
    });
  }

  lines.sort((a, b) =>
    categoryOrder(a.category) - categoryOrder(b.category) ||
    a.name.localeCompare(b.name));

  return lines;
}

/**
 * The bucket's generic name, first letter capitalised, rest as written. A
 * product's name beats an ingredient's own `item_name` — the product is the
 * curated one — and within each, the first by recipe position then ingredient
 * index, so the name is stable across re-derivations. Null when no ingredient
 * in the bucket has a generic name.
 */
function displayName(candidates: NameCandidate[]): string | null {
  const first = candidates
    .filter((c) => c.generic !== null)
    .sort((a, b) =>
      Number(b.fromProduct) - Number(a.fromProduct) ||
      a.sortOrder - b.sortOrder ||
      a.index - b.index)[0];
  return first?.generic ? capitalise(first.generic) : null;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Shortest wins because shortest is reliably the least recipe-specific:
 * "Beef mince" over "Beef mince (lean, for ragu)". Ties break on the owning
 * recipe's position then the ingredient's index, so the chosen name is stable
 * across re-derivations rather than shuffling.
 */
function shortestName(candidates: NameCandidate[]): string {
  return [...candidates].sort((a, b) =>
    a.raw.length - b.raw.length ||
    a.sortOrder - b.sortOrder ||
    a.index - b.index)[0].raw;
}
