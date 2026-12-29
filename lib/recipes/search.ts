import Fuse from 'fuse.js';

export type SearchableRecipe = {
  title: string;
  ingredients: { item: string; item_name?: string }[];
};

/** Fuzzy search for every word, over title and ingredient names. A blank query returns the input unchanged. */
export function searchRecipes<T extends SearchableRecipe>(recipes: T[], query: string): T[] {
  const q = query.trim();
  if (!q) return recipes;
  const fuse = new Fuse(recipes, {
    keys: [
      { name: 'title', weight: 2 },
      'ingredients.item',
      'ingredients.item_name',
    ],
    // Forgives a typo, or two swapped letters in a longer word, but not an unrelated word.
    threshold: 0.29,
    includeScore: true,
    ignoreLocation: true,
  });
  // Every word has to match, but each can match anywhere: "beef pasta" finds a pasta with beef in it.
  const scores = new Map<T, number>();
  q.split(/\s+/).forEach((word, i) => {
    const hits = new Map(fuse.search(word).map((h) => [h.item, h.score ?? 0]));
    if (i === 0) hits.forEach((score, r) => scores.set(r, score));
    else for (const [r, score] of [...scores]) {
      const more = hits.get(r);
      if (more === undefined) scores.delete(r);
      else scores.set(r, score + more);
    }
  });
  return [...scores].sort((a, b) => a[1] - b[1]).map(([r]) => r);
}
