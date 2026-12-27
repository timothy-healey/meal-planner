import type { Amount, Ingredient, LibraryRecipe } from '../../meal_plan.types';
import type { RecipeRow } from '../../types/db';
import { parseAmountString } from '../amount';

// At the import boundary the incoming JSON may still be v1.1 with a string `amount`.
// Loosen the type so callers can pass either shape; we narrow before storing.
export type IngredientInput = {
  item: string;
  amount: string | Amount;
  product_id?: string;
  item_name?: string;
};
export type RecipeInput = Omit<LibraryRecipe, 'ingredients'> & { ingredients: IngredientInput[] };

function coerceIngredient(ing: IngredientInput): Ingredient {
  const out: Ingredient = {
    item: ing.item,
    amount: typeof ing.amount === 'string' ? parseAmountString(ing.amount) : ing.amount,
  };
  if (typeof ing.product_id === 'string') out.product_id = ing.product_id;
  if (typeof ing.item_name === 'string' && ing.item_name.trim()) {
    out.item_name = ing.item_name.trim();
  }
  return out;
}

export function toRecipeRow(r: RecipeInput, now: string): RecipeRow {
  return {
    id: r.id,
    title: r.title,
    meal_type: r.meal_type,
    servings: r.servings,
    calories_per_serve: r.calories_per_serve,
    protein_per_serve_g: r.protein_per_serve_g,
    cook_method: r.cook_method,
    prep_minutes: r.prep_minutes,
    cook_minutes: r.cook_minutes,
    ingredients_json: JSON.stringify(r.ingredients.map(coerceIngredient)),
    method_steps_json: JSON.stringify(r.method_steps ?? (r.method ? [r.method] : [])),
    is_favourite: 0,
    source: 'imported',
    notes: r.notes ?? null,
    created_at: now,
    source_url: r.source_url ?? null,
    creator: r.creator ?? null,
    completeness: r.completeness ?? null,
    image_file: null,
    image_source: null,
    image_url: null,
  };
}

/** An incoming ingredient without `item_name` takes it from the stored one with the same trimmed `item`. */
export function carryItemNames(incoming: Ingredient[], stored: Ingredient[]): Ingredient[] {
  const names = new Map<string, string>();
  for (const s of stored) {
    if (s.item_name) names.set(s.item.trim(), s.item_name);
  }
  return incoming.map((ing) => {
    if (ing.item_name) return ing;
    const name = names.get(ing.item.trim());
    return name ? { ...ing, item_name: name } : ing;
  });
}
