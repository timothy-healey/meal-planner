import Fuse from 'fuse.js';

export type SearchableRecipe = {
  title: string;
  ingredients: { item: string; item_name?: string }[];
};

/** Fuzzy search over title and ingredient names. A blank query returns the input unchanged. */
export function searchRecipes<T extends SearchableRecipe>(recipes: T[], query: string): T[] {
  const q = query.trim();
  if (!q) return recipes;
  const fuse = new Fuse(recipes, {
    keys: [
      { name: 'title', weight: 2 },
      'ingredients.item',
      'ingredients.item_name',
    ],
    threshold: 0.35,
    ignoreLocation: true,
  });
  return fuse.search(q).map((hit) => hit.item);
}
