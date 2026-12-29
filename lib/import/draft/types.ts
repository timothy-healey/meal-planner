import type { Ingredient } from '../../../meal_plan.types';

/** An ingredient read by rules. `check` says why a person should look at it before saving. */
export interface DraftIngredient extends Ingredient {
  /** The line it was read from. */
  source: string;
  check?: string;
}

/** A recipe read from a page, caption or picture. Anything not found is null, never guessed. */
export interface RecipeDraft {
  title: string | null;
  servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  calories_per_serve: number | null;
  protein_per_serve_g: number | null;
  ingredients: DraftIngredient[];
  method_steps: string[];
  notes: string[];
  /** Lines the rules couldn't place, for the person to sort. */
  unsorted: string[];
  /** Lines left out on purpose, kept so nothing goes missing silently. */
  ignored: string[];
  source_url?: string;
  creator?: string;
  image_url?: string;
}
