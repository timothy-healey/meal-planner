import type { Recipe } from '../../../meal_plan.types';
import type { RecipeInput } from '../recipe';
import { parseIngredientLine } from './ingredientLine';
import type { DraftIngredient, RecipeDraft } from './types';

/** A draft as it is edited on screen: numbers are the text in their fields, blank when unknown. */
export interface DraftForm {
  title: string;
  meal_type: Recipe['meal_type'] | null;
  servings: string;
  prep: string;
  cook: string;
  calories: string;
  protein: string;
  ingredients: DraftIngredient[];
  method_steps: string[];
  unsorted: string[];
  notes: string;
  source_url?: string;
  creator?: string;
  image_url?: string;
}

const text = (n: number | null) => (n === null ? '' : String(Math.round(n)));
const number = (s: string) => Math.round(Number(s.replace(',', '.'))) || 0;

export function toForm(d: RecipeDraft): DraftForm {
  return {
    title: d.title ?? '',
    meal_type: null,
    servings: text(d.servings),
    prep: text(d.prep_minutes),
    cook: text(d.cook_minutes),
    calories: text(d.calories_per_serve),
    protein: text(d.protein_per_serve_g),
    ingredients: d.ingredients,
    method_steps: d.method_steps,
    unsorted: d.unsorted,
    notes: d.notes.join('\n'),
    source_url: d.source_url,
    creator: d.creator,
    image_url: d.image_url,
  };
}

/** Flagged ingredients and unsorted lines still waiting for a person. */
export function thingsToCheck(f: DraftForm): number {
  return f.unsorted.length + f.ingredients.filter((i) => i.check).length;
}

/** Moves the unsorted line at `index` to where the person says it belongs. */
export function sortLine(f: DraftForm, index: number, to: 'ingredient' | 'step' | 'ignore'): DraftForm {
  const line = f.unsorted[index];
  const next = { ...f, unsorted: f.unsorted.filter((_, i) => i !== index) };
  if (to === 'step') next.method_steps = [...f.method_steps, line];
  if (to === 'ingredient') {
    const { check: _, ...ingredient } = parseIngredientLine(line);
    next.ingredients = [...f.ingredients, ingredient];
  }
  return next;
}

/** The first thing a recipe can't be saved without, or null when it's ready. */
export function missingToSave(f: DraftForm): string | null {
  if (!f.title.trim()) return 'Add a name';
  if (!f.meal_type) return 'Choose a meal';
  if (number(f.servings) < 1) return 'Add how many it serves';
  if (f.ingredients.length === 0) return 'Add an ingredient';
  return null;
}

/** The form as a recipe to save. Call only once `missingToSave` returns null. Unknown numbers become 0. */
export function toRecipeInput(f: DraftForm, id: string): RecipeInput {
  return {
    id,
    title: f.title.trim(),
    meal_type: f.meal_type ?? 'dinner',
    servings: number(f.servings),
    calories_per_serve: number(f.calories),
    protein_per_serve_g: number(f.protein),
    cook_method: '',
    prep_minutes: number(f.prep),
    cook_minutes: number(f.cook),
    ingredients: f.ingredients.map(({ item, amount }) => ({ item, amount })),
    method_steps: f.method_steps,
    completeness: f.method_steps.length > 0 ? 'full' : 'incomplete',
    ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
    ...(f.source_url ? { source_url: f.source_url } : {}),
    ...(f.creator ? { creator: f.creator } : {}),
    ...(f.image_url ? { image_url: f.image_url } : {}),
  };
}
