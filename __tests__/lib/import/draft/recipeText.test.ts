import { findPageUrl, parseRecipeText } from '../../../../lib/import/draft/recipeText';

const items = (text: string) => parseRecipeText(text).ingredients.map((i) => i.item);

describe('parseRecipeText', () => {
  // Copied from a web page: method first, step numbers on their own lines, no title.
  const page = `
Introduction

A quick lunch.
Method
1
Drain the beans.
Mash them
2
Slice the rolls
Products featured in this recipe
Roll 6 Pack
View product
Ingredients

    Roll 6-Pack
    1 avocado, sliced
    4 tbsp salsa
`;

  it('joins steps numbered on their own line', () => {
    expect(parseRecipeText(page).method_steps).toEqual(['Drain the beans. Mash them', 'Slice the rolls']);
  });

  it('reads ingredients that come after the method', () => {
    expect(items(page)).toEqual(['Roll 6-Pack', 'avocado, sliced', 'salsa']);
  });

  it('leaves the title blank when there is none', () => {
    expect(parseRecipeText(page).title).toBeNull();
  });

  it('keeps the introduction as a note and lists shop links as ignored', () => {
    const d = parseRecipeText(page);
    expect(d.notes).toEqual(['A quick lunch.']);
    expect(d.ignored).toEqual(['Roll 6 Pack', 'View product']);
    expect(d.unsorted).toEqual([]);
  });

  const card = `
Lemon Shrimp Pasta
SERVINGS: 4
PREPPING TIME: 15 MIN
COOKING TIME: 20 MIN
Ingredients
1 lb large shrimp, peeled
and deveined
a pinch of salt
1/2 cup finely chopped
fresh parsley
Instructions
• Cook the pasta: Boil water.
Add the pasta.
• Serve: Eat
immediately.
Tips and Variations
Use whole grain pasta.
`;

  it('reads the title, serves and times', () => {
    expect(parseRecipeText(card)).toMatchObject({ title: 'Lemon Shrimp Pasta', servings: 4, prep_minutes: 15, cook_minutes: 20 });
  });

  it('joins an ingredient that wraps onto a second line', () => {
    expect(items(card)).toEqual(['large shrimp, peeled and deveined', 'salt', 'finely chopped fresh parsley']);
  });

  it('joins bulleted steps that wrap', () => {
    expect(parseRecipeText(card).method_steps).toEqual(['Cook the pasta: Boil water. Add the pasta.', 'Serve: Eat immediately.']);
  });

  it('keeps tips as notes', () => {
    expect(parseRecipeText(card).notes).toEqual(['Use whole grain pasta.']);
  });

  it('starts a step at each inline number, even out of order with amounts', () => {
    const d = parseRecipeText('Soup\nDirections\n1. Boil 2 cups water\n2. Add\n3 eggs and stir');
    expect(d.method_steps).toEqual(['Boil 2 cups water', 'Add 3 eggs and stir']);
  });

  it('asks about an ingredient listed twice', () => {
    const d = parseRecipeText('Slice\nIngredients\n3 eggs\n50 g butter\n3 eggs');
    expect(d.ingredients.map((i) => i.check)).toEqual([undefined, undefined, 'Listed twice']);
  });

  it('asks about a count that is high for the serves', () => {
    const d = parseRecipeText('Salad\nServes 1\nIngredients\n12 lemon\n2 eggs');
    expect(d.ingredients.map((i) => i.check)).toEqual(['12 looks high for 1 serve', undefined]);
  });

  it('reads a caption, and leaves chat for the person to sort', () => {
    const d = parseRecipeText('Pesto pasta salad\n444 cal | 41g protein\n\nIngredients (serves 1)\n125g chicken breast\n15g pesto\n\nSave this for later!');
    expect(d).toMatchObject({ title: 'Pesto pasta salad', calories_per_serve: 444, protein_per_serve_g: 41, servings: 1 });
    expect(d.ingredients.map((i) => i.item)).toEqual(['chicken breast', 'pesto']);
    expect(d.unsorted).toEqual(['Save this for later!']);
  });

  it('reads measured lines without any headings', () => {
    const d = parseRecipeText('Omelette\n3 eggs\n10g butter\n1. Melt the butter\n2. Add the eggs');
    expect(d.ingredients.map((i) => i.item)).toEqual(['eggs', 'butter']);
    expect(d.method_steps).toEqual(['Melt the butter', 'Add the eggs']);
  });

  it('puts a lone time in cook time', () => {
    expect(parseRecipeText('Slice\n2 servings\n15 minutes\nIngredients\n3 eggs')).toMatchObject({ servings: 2, cook_minutes: 15, unsorted: [] });
  });

  it('knows a heading with one letter misread', () => {
    expect(parseRecipeText('Soup\nIngredients\n3 eggs\nMethoo\n1. Boil').method_steps).toEqual(['Boil']);
  });

  it('leaves a subtitle unsorted', () => {
    expect(parseRecipeText('Apple squares\nWith cinnamon\nIngredients\n3 eggs').unsorted).toEqual(['With cinnamon']);
  });
});

describe('findPageUrl', () => {
  it('finds the address a browser prints on a saved page', () => {
    expect(findPageUrl('Dumplings | Shop https://www.example.com/recipes/dumplings\n1 of 3')).toBe('https://www.example.com/recipes/dumplings');
  });
  it('returns null without one', () => expect(findPageUrl('3 eggs')).toBeNull());
});
