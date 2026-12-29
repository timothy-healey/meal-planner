import { useCallback, useState } from 'react';
import { useDb, usePlanVersion } from '../providers/DatabaseProvider';
import { toRecipeInput, type DraftForm } from '../lib/import/draft/form';
import { toRecipeRow } from '../lib/import/recipe';
import { upsertRecipes } from '../lib/import/upsertRecipes';
import { fetchRecipeImages } from '../lib/recipes/images';
import { generateId } from '../lib/uuid';

/** Saves a checked draft as a new recipe. Its picture downloads afterwards, so saving never waits for it. */
export function useSaveRecipe() {
  const db = useDb();
  const { bumpPlanVersion } = usePlanVersion();
  const [saving, setSaving] = useState(false);

  /** The new recipe's id. Throws if the database refuses it, leaving nothing half saved. */
  const save = useCallback(async (form: DraftForm): Promise<string> => {
    setSaving(true);
    try {
      const recipe = toRecipeInput(form, generateId());
      await upsertRecipes(db, [toRecipeRow(recipe, new Date().toISOString())]);
      bumpPlanVersion();
      if (recipe.image_url) {
        fetchRecipeImages(db, [{ recipeId: recipe.id, imageUrl: recipe.image_url }])
          .then(({ saved }) => { if (saved > 0) bumpPlanVersion(); })
          .catch((e) => console.warn("Couldn't fetch the new recipe's picture", e));
      }
      return recipe.id;
    } finally {
      setSaving(false);
    }
  }, [db, bumpPlanVersion]);

  return { save, saving };
}
