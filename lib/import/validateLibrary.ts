import type { RecipeLibrary } from '../../meal_plan.types';
import { ValidationError } from './validate';

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];
const COMPLETENESS = [
  'full', 'creator_site', 'method_filled', 'amounts_missing', 'amounts_estimated', 'incomplete',
];
const NUMBER_FIELDS = ['calories_per_serve', 'protein_per_serve_g', 'prep_minutes', 'cook_minutes'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** First problem with one recipe, as `<field> <problem>`, or null when it's fine. */
function recipeProblem(r: Record<string, unknown>): string | null {
  if (typeof r.title !== 'string' || !r.title.trim()) return 'title is required';
  if (typeof r.meal_type !== 'string' || !MEAL_TYPES.includes(r.meal_type)) {
    return 'meal_type must be breakfast, lunch, dinner or snack';
  }
  if (!isNumber(r.servings)) return 'servings must be a number';
  if (r.servings <= 0) return 'servings must be above 0';
  for (const f of NUMBER_FIELDS) {
    if (!isNumber(r[f])) return `${f} must be a number`;
  }
  if (!Array.isArray(r.ingredients)) return 'ingredients must be a list';
  for (let i = 0; i < r.ingredients.length; i++) {
    const ing = r.ingredients[i];
    if (!isObject(ing) || typeof ing.item !== 'string' || !ing.item.trim()) {
      return `ingredients[${i}].item is required`;
    }
  }
  if (r.completeness !== undefined && r.completeness !== null) {
    if (typeof r.completeness !== 'string' || !COMPLETENESS.includes(r.completeness)) {
      return `completeness must be one of ${COMPLETENESS.join(', ')}`;
    }
  }
  if (r.image_url !== undefined && typeof r.image_url !== 'string') return 'image_url must be text';
  return null;
}

export function validateRecipeLibrary(data: unknown): asserts data is RecipeLibrary {
  if (!isObject(data) || data.kind !== 'recipe_library') {
    throw new ValidationError('This is a meal plan file. Import it as a plan, not recipes.');
  }
  if (!Array.isArray(data.recipes) || data.recipes.length === 0) {
    throw new ValidationError('No recipes in this file.');
  }
  const seen = new Set<string>();
  data.recipes.forEach((r: unknown, index: number) => {
    const id = isObject(r) && typeof r.id === 'string' && r.id.trim() ? r.id : null;
    const label = id ?? `#${index + 1}`;
    if (!isObject(r)) throw new ValidationError(`Recipe "${label}": must be an object`);
    if (!id) throw new ValidationError(`Recipe "${label}": id is required`);
    const problem = recipeProblem(r);
    if (problem) throw new ValidationError(`Recipe "${label}": ${problem}`);
    if (seen.has(id)) throw new ValidationError(`Recipe "${id}" appears twice.`);
    seen.add(id);
  });
}
