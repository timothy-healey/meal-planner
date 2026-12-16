import { validateRecipeLibrary } from '../../../lib/import/validateLibrary';
import { ValidationError } from '../../../lib/import/validate';
import example from '../../../regenerate/recipe_library.example.json';

const recipe = (over: Record<string, unknown> = {}) => ({
  id: 'beef_stew', title: 'Beef stew', meal_type: 'dinner', servings: 4,
  calories_per_serve: 500, protein_per_serve_g: 40, cook_method: 'stove',
  prep_minutes: 10, cook_minutes: 60,
  ingredients: [{ item: 'beef', amount: { kind: 'measured', value: 500, unit: 'g' } }],
  method_steps: ['Cook.'], ...over,
});
const lib = (recipes: unknown, over: Record<string, unknown> = {}) =>
  ({ schema_version: '1', kind: 'recipe_library', recipes, ...over });

function msg(data: unknown): string | null {
  try { validateRecipeLibrary(data); return null; } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    return (e as Error).message;
  }
}

describe('validateRecipeLibrary', () => {
  it('accepts a valid file, including zero-ingredient recipes', () => {
    expect(msg(lib([recipe(), recipe({ id: 'toast', ingredients: [] })]))).toBeNull();
  });

  it.each([
    ['no kind', { recipes: [recipe()] }],
    ['wrong kind', lib([recipe()], { kind: 'meal_plan' })],
    ['not an object', 'nope'],
  ])('rejects %s as a plan file', (_n, data) => {
    expect(msg(data)).toBe('This is a meal plan file. Import it as a plan, not recipes.');
  });

  it.each([
    ['missing', { schema_version: '1', kind: 'recipe_library' }],
    ['not an array', lib('x')],
    ['empty', lib([])],
  ])('rejects recipes %s', (_n, data) => {
    expect(msg(data)).toBe('No recipes in this file.');
  });

  it.each([
    ['title missing', { title: undefined }, 'Recipe "beef_stew": title is required'],
    ['bad meal_type', { meal_type: 'brunch' }, 'Recipe "beef_stew": meal_type must be breakfast, lunch, dinner or snack'],
    ['servings zero', { servings: 0 }, 'Recipe "beef_stew": servings must be above 0'],
    ['servings negative', { servings: -2 }, 'Recipe "beef_stew": servings must be above 0'],
    ['calories string', { calories_per_serve: '500' }, 'Recipe "beef_stew": calories_per_serve must be a number'],
    ['protein missing', { protein_per_serve_g: undefined }, 'Recipe "beef_stew": protein_per_serve_g must be a number'],
    ['prep string', { prep_minutes: 'x' }, 'Recipe "beef_stew": prep_minutes must be a number'],
    ['cook NaN', { cook_minutes: NaN }, 'Recipe "beef_stew": cook_minutes must be a number'],
    ['ingredients not array', { ingredients: 'beef' }, 'Recipe "beef_stew": ingredients must be a list'],
    ['ingredient no item', { ingredients: [{ amount: { kind: 'note', text: 'x' } }] }, 'Recipe "beef_stew": ingredients[0].item is required'],
    ['non-string image_url', { image_url: 5 }, 'Recipe "beef_stew": image_url must be text'],
    ['bad completeness', { completeness: 'great' }, 'Recipe "beef_stew": completeness must be one of full, creator_site, method_filled, amounts_missing, amounts_estimated, incomplete'],
  ])('rejects a recipe with %s', (_n, over, expected) => {
    expect(msg(lib([recipe(over)]))).toBe(expected);
  });

  it('names a recipe without an id by position', () => {
    expect(msg(lib([recipe(), recipe({ id: undefined })]))).toBe('Recipe "#2": id is required');
  });

  it('rejects duplicate ids', () => {
    expect(msg(lib([recipe(), recipe()]))).toBe('Recipe "beef_stew" appears twice.');
  });

  it('accepts the example file Claude is shown', () => {
    expect(msg(example)).toBeNull();
  });
});
