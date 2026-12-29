import { estimateNutrition } from '../nutrition/estimate';
import { rollupMacros } from '../rollupMacros';
import type { ProductRow } from '../../types/db';
import type { Ingredient } from '../../meal_plan.types';

export interface MacrosPerServe {
  cal: number;
  protein_g: number;
  /** Known only once every ingredient that matters carries nutrition, or when estimated. */
  carbs_g: number | null;
  fat_g: number | null;
  /** Worked out from generic foods because the recipe gave no calories. */
  estimated?: true;
}

interface RecipeMacros {
  ingredients: Ingredient[];
  servings: number;
  calories_per_serve: number;
  protein_per_serve_g: number;
}

/**
 * Ingredient nutrition once every ingredient that matters has it, else the recipe's own numbers. A part total
 * can be wildly low: tag only the vegetables and a 650 cal salmon dinner reads as 36. A recipe with no calories
 * of its own gets an estimate.
 */
export function macrosPerServe(recipe: RecipeMacros, products: Map<string, ProductRow>): MacrosPerServe {
  const links: Record<number, ProductRow> = {};
  recipe.ingredients.forEach((ing, i) => {
    const product = ing.product_id ? products.get(ing.product_id) : undefined;
    if (product) links[i] = product;
  });
  const rollup = rollupMacros(recipe.ingredients, links, recipe.servings);
  if (!rollup || rollup.isPartial) {
    const estimate = recipe.calories_per_serve > 0 ? null : estimateNutrition(recipe.ingredients, recipe.servings).perServe;
    if (estimate) {
      return { ...estimate, protein_g: recipe.protein_per_serve_g || estimate.protein_g, estimated: true };
    }
    return {
      cal: recipe.calories_per_serve, protein_g: recipe.protein_per_serve_g,
      carbs_g: null, fat_g: null,
    };
  }
  const { cal, protein_g, carbs_g, fat_g } = rollup.perServe;
  return {
    cal: Math.round(cal), protein_g: Math.round(protein_g),
    carbs_g: Math.round(carbs_g), fat_g: Math.round(fat_g),
  };
}
