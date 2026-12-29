import { parseRecipePage } from '../../../../lib/import/draft/recipePage';

const html = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'Organization' })}</script>
<script type="application/ld+json">
${JSON.stringify(data)}
</script></head></html>`;

const recipe = {
  '@type': 'Recipe', name: 'Butter &amp; Jam Cookies', url: 'https://example.com/cookies',
  image: ['https://example.com/a.jpg'], author: { '@type': 'Organization', name: 'Example Bakery' },
  prepTime: 'PT1H26M', cookTime: 'PT11M', recipeYield: '12',
  recipeIngredient: ['80g unsalted butter', '1 tsp vanilla'],
  recipeInstructions: [{ '@type': 'HowToStep', text: 'Brown the butter' }, { '@type': 'HowToStep', text: 'Bake' }],
};

describe('parseRecipePage', () => {
  it('reads the recipe data a page embeds', () => {
    const d = parseRecipePage(html(recipe));
    expect(d).toMatchObject({
      title: 'Butter & Jam Cookies', servings: 12, prep_minutes: 86, cook_minutes: 11,
      method_steps: ['Brown the butter', 'Bake'], source_url: 'https://example.com/cookies',
      creator: 'Example Bakery', image_url: 'https://example.com/a.jpg', calories_per_serve: null,
    });
    expect(d?.ingredients.map((i) => i.item)).toEqual(['unsalted butter', 'vanilla']);
  });

  it('finds a recipe inside a graph, with step sections and nutrition', () => {
    const d = parseRecipePage(html({ '@graph': [{ '@type': 'WebPage' }, {
      ...recipe, '@type': ['Recipe'], recipeYield: ['4', '4 servings'], image: { url: 'https://example.com/b.jpg' },
      nutrition: { calories: '444 kcal', proteinContent: '41 g' },
      recipeInstructions: [{ '@type': 'HowToSection', name: 'Dough', itemListElement: [{ '@type': 'HowToStep', text: 'Mix' }] }],
    }] }));
    expect(d).toMatchObject({ servings: 4, calories_per_serve: 444, protein_per_serve_g: 41, method_steps: ['Mix'], image_url: 'https://example.com/b.jpg' });
  });

  it('returns null when the page has no recipe data', () => {
    expect(parseRecipePage('<html></html>')).toBeNull();
  });

  it('skips a block of broken data', () => {
    expect(parseRecipePage(`<script type="application/ld+json">{oops</script>${html(recipe)}`)?.title).toBe('Butter & Jam Cookies');
  });
});
