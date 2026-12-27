import { useMemo, useState } from 'react';
import type { Ingredient } from '../meal_plan.types';
import { PROTEINS, recipeProteins, type Protein } from '../lib/recipes/proteins';
import { searchRecipes } from '../lib/recipes/search';

interface FilterableRecipe {
  id: string;
  title: string;
  meal_type: string;
  ingredients: Ingredient[];
}

const NONE: ReadonlySet<string> = new Set();

/** Search and filters over the library, shared by the Recipes tab and the add-recipe sheet. */
export function useRecipeFilters<T extends FilterableRecipe>(
  recipes: T[],
  /** Leave out to go without the "This week" filter. */
  inPlanIds: ReadonlySet<string> = NONE,
) {
  const [query, setQuery] = useState('');
  const [meal, setMeal] = useState<string | null>(null);
  const [protein, setProtein] = useState<Protein | null>(null);
  const [thisWeekOn, setThisWeek] = useState(false);
  // With nothing planned the chip is hidden, so it can't be left filtering everything out.
  const hasThisWeek = inPlanIds.size > 0;
  const thisWeek = thisWeekOn && hasThisWeek;
  const searching = query.trim().length > 0;
  const hasFilters = meal !== null || protein !== null || thisWeek;

  const proteinsById = useMemo(
    () => new Map(recipes.map((r) => [r.id, recipeProteins(r.ingredients)])),
    [recipes],
  );
  const proteinOptions = useMemo(() => {
    const present = new Set([...proteinsById.values()].flat());
    return PROTEINS.filter((p) => present.has(p)).map((p) => ({ value: p, label: p }));
  }, [proteinsById]);

  const shown = useMemo(
    () => searchRecipes(recipes, query).filter(
      (r) => (meal === null || r.meal_type === meal)
        && (protein === null || proteinsById.get(r.id)?.includes(protein))
        && (!thisWeek || inPlanIds.has(r.id)),
    ),
    [recipes, query, meal, protein, proteinsById, thisWeek, inPlanIds],
  );

  const clear = () => {
    setQuery('');
    setMeal(null);
    setProtein(null);
    setThisWeek(false);
  };

  const noMatchText = !searching
    ? 'No recipes match these filters.'
    : `No recipes match "${query.trim()}"${hasFilters ? ' with these filters' : ''}.`;

  return {
    query, setQuery, meal, setMeal, protein, setProtein, proteinOptions,
    thisWeek, setThisWeek, hasThisWeek,
    shown, searching, filtering: searching || hasFilters, clear, noMatchText,
  };
}

export type RecipeFilters = Omit<ReturnType<typeof useRecipeFilters>, 'shown'>;
