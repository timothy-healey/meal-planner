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
    ['ingredient amount missing', { ingredients: [{ item: 'beef' }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['ingredient amount null', { ingredients: [{ item: 'beef', amount: null }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['amount unknown kind', { ingredients: [{ item: 'beef', amount: { kind: 'pinch' } }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['measured value text', { ingredients: [{ item: 'a', amount: { kind: 'measured', value: '5', unit: 'g' } }, { item: 'b', amount: { kind: 'note', text: 'x' } }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['measured bad unit', { ingredients: [{ item: 'a', amount: { kind: 'measured', value: 5, unit: 'cups' } }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['custom without unit', { ingredients: [{ item: 'a', amount: { kind: 'custom', value: 5 } }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['note without text', { ingredients: [{ item: 'a', amount: { kind: 'note' } }] }, 'Recipe "beef_stew": ingredients[0].amount must be a measured, custom or note amount'],
    ['method_steps missing', { method_steps: undefined }, 'Recipe "beef_stew": method_steps must be a list of text'],
    ['method_steps a string', { method_steps: 'Cook.' }, 'Recipe "beef_stew": method_steps must be a list of text'],
    ['method_steps with a non-string', { method_steps: ['Cook.', 2] }, 'Recipe "beef_stew": method_steps must be a list of text'],
    ['cook_method missing', { cook_method: undefined }, 'Recipe "beef_stew": cook_method must be text'],
    ['non-string creator', { creator: 5 }, 'Recipe "beef_stew": creator must be text'],
    ['non-string notes', { notes: ['x'] }, 'Recipe "beef_stew": notes must be text'],
    ['non-string source_url', { source_url: 5 }, 'Recipe "beef_stew": source_url must be text'],
    ['null creator', { creator: null }, 'Recipe "beef_stew": creator must be text'],
    ['bad completeness', { completeness: 'great' }, 'Recipe "beef_stew": completeness must be one of full, creator_site, method_filled, amounts_missing, amounts_estimated, incomplete'],
  ])('rejects a recipe with %s', (_n, over, expected) => {
    expect(msg(lib([recipe(over)]))).toBe(expected);
  });

  it('accepts measured, custom and note amounts, and the older string form', () => {
    expect(msg(lib([recipe({ ingredients: [
      { item: 'a', amount: { kind: 'measured', value: 2, unit: 'unit' } },
      { item: 'b', amount: { kind: 'custom', value: 1, unit: 'bunch' } },
      { item: 'c', amount: { kind: 'note', text: 'to taste' } },
      { item: 'd', amount: '2 tbsp' },
    ] })]))).toBeNull();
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
