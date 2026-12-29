import { emptyDraft, parseRecipeText } from '../../../../lib/import/draft/recipeText';
import { missingToSave, sortLine, thingsToCheck, toForm, toRecipeInput } from '../../../../lib/import/draft/form';
import { validateRecipeLibrary } from '../../../../lib/import/validateLibrary';

const text = 'Pesto pasta\nWith basil\n444 cal | 41g protein\nIngredients (serves 1)\n125g chicken\nRolls\nMethod\n1. Cook\nTips\nUse less salt.';
const form = () => toForm(parseRecipeText(text));

describe('draft form', () => {
  it('shows found numbers as text and leaves the rest blank', () => {
    expect(form()).toMatchObject({ title: 'Pesto pasta', servings: '1', calories: '444', protein: '41', prep: '', cook: '', meal_type: null, notes: 'Use less salt.' });
  });

  it('counts flagged ingredients and unsorted lines', () => expect(thingsToCheck(form())).toBe(2));

  it('sorts a line into ingredients, steps or nowhere', () => {
    const ing = sortLine(form(), 0, 'ingredient');
    expect(ing.unsorted).toEqual([]);
    expect(ing.ingredients.at(-1)).toMatchObject({ item: 'With basil' });
    expect(ing.ingredients.at(-1)?.check).toBeUndefined(); // the person just placed it
    expect(sortLine(form(), 0, 'step').method_steps).toEqual(['Cook', 'With basil']);
    const gone = sortLine(form(), 0, 'ignore');
    expect([gone.unsorted, gone.method_steps]).toEqual([[], ['Cook']]);
  });

  it('says what is still needed before saving', () => {
    const f = { ...form(), meal_type: 'lunch' as const };
    expect(missingToSave({ ...f, title: ' ' })).toBe('Add a name');
    expect(missingToSave({ ...f, meal_type: null })).toBe('Choose a meal');
    expect(missingToSave({ ...f, servings: '' })).toBe('Add how many it serves');
    expect(missingToSave({ ...f, servings: '0' })).toBe('Add how many it serves');
    expect(missingToSave({ ...f, ingredients: [] })).toBe('Add an ingredient');
    expect(missingToSave(f)).toBeNull();
  });

  it('makes a recipe the importer accepts, without the checking details', () => {
    const r = toRecipeInput({ ...form(), meal_type: 'lunch' }, 'id1');
    expect(() => validateRecipeLibrary({ kind: 'recipe_library', recipes: [r] })).not.toThrow();
    expect(r).toMatchObject({ id: 'id1', servings: 1, calories_per_serve: 444, prep_minutes: 0, completeness: 'full', notes: 'Use less salt.' });
    expect(r.ingredients[0]).toEqual({ item: 'chicken', amount: { kind: 'measured', value: 125, unit: 'g' } });
  });

  it('marks a recipe with no method as incomplete', () => {
    expect(toRecipeInput({ ...toForm(emptyDraft()), title: 'a', meal_type: 'snack', servings: '2' }, 'x').completeness).toBe('incomplete');
  });
});
