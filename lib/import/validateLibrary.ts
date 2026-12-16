import type { RecipeLibrary } from '../../meal_plan.types';
import { ValidationError } from './validate';

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];
const COMPLETENESS = [
  'full', 'creator_site', 'method_filled', 'amounts_missing', 'amounts_estimated', 'incomplete',
];
const UNITS = ['g', 'kg', 'mL', 'L', 'unit'];
const TEXT_FIELDS = ['source_url', 'creator', 'notes', 'image_url'];
const NUMBER_FIELDS = ['calories_per_serve', 'protein_per_serve_g', 'prep_minutes', 'cook_minutes'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Whether an ingredient amount can be stored and read back. Accepts the three Amount shapes,
 * and a plain string (the v1.1 form), which the importer parses into one of them.
 */
function validAmount(a: unknown): boolean {
  if (typeof a === 'string') return true;
  if (!isObject(a)) return false;
  if (a.kind === 'note') return typeof a.text === 'string';
  if (a.kind === 'measured') return isNumber(a.value) && typeof a.unit === 'string' && UNITS.includes(a.unit);
  if (a.kind === 'custom') return isNumber(a.value) && typeof a.unit === 'string';
  return false;
}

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
    if (!validAmount(ing.amount)) {
      return `ingredients[${i}].amount must be a measured, custom or note amount`;
    }
  }
  if (typeof r.cook_method !== 'string') return 'cook_method must be text';
  if (!Array.isArray(r.method_steps) || r.method_steps.some((s) => typeof s !== 'string')) {
    return 'method_steps must be a list of text';
  }
  if (r.completeness !== undefined && r.completeness !== null) {
    if (typeof r.completeness !== 'string' || !COMPLETENESS.includes(r.completeness)) {
      return `completeness must be one of ${COMPLETENESS.join(', ')}`;
    }
  }
  for (const f of TEXT_FIELDS) {
    if (r[f] !== undefined && typeof r[f] !== 'string') return `${f} must be text`;
  }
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
