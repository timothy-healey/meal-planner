import { rollupMacros } from '../rollupMacros';
import type { ProductRow } from '../../types/db';
import type { Ingredient } from '../../meal_plan.types';

export interface MacrosPerServe {
  cal: number;
  protein_g: number;
  /** Known only once ingredients carry nutrition. */
  carbs_g: number | null;
  fat_g: number | null;
  /** Some ingredients have no nutrition yet, so the totals are a floor. */
  isPartial: boolean;
}

interface RecipeMacros {
  ingredients: Ingredient[];
  servings: number;
  calories_per_serve: number;
  protein_per_serve_g: number;
}

/** The recipe page's rule: ingredient nutrition when there is any, else the recipe's own numbers. */
export function macrosPerServe(recipe: RecipeMacros, products: Map<string, ProductRow>): MacrosPerServe {
  const links: Record<number, ProductRow> = {};
  recipe.ingredients.forEach((ing, i) => {
    const product = ing.product_id ? products.get(ing.product_id) : undefined;
    if (product) links[i] = product;
  });
  const rollup = rollupMacros(recipe.ingredients, links, recipe.servings);
  if (!rollup) {
    return {
      cal: recipe.calories_per_serve, protein_g: recipe.protein_per_serve_g,
      carbs_g: null, fat_g: null, isPartial: false,
    };
  }
  const { cal, protein_g, carbs_g, fat_g } = rollup.perServe;
  return {
    cal: Math.round(cal), protein_g: Math.round(protein_g),
    carbs_g: Math.round(carbs_g), fat_g: Math.round(fat_g),
    isPartial: rollup.isPartial,
  };
}
