import { useEffect, useState } from 'react';
import { useDb, usePlanVersion } from '../providers/DatabaseProvider';
import type { RecipeRow, RecipeCompleteness, RecipeImageSource } from '../types/db';
import type { Ingredient } from '../meal_plan.types';
import { parseAmountString } from '../lib/amount';
import { reDeriveActivePlan } from '../lib/plan/reDeriveActivePlan';
import { storeRecipeImage, deleteRecipeImage } from '../lib/recipes/images';

export interface Recipe {
  id: string;
  title: string;
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  servings: number;
  calories_per_serve: number;
  protein_per_serve_g: number;
  cook_method: string;
  prep_minutes: number;
  cook_minutes: number;
  ingredients: Ingredient[];
  method_steps: string[];
  is_favourite: boolean;
  notes: string | null;
  source_url: string | null;
  creator: string | null;
  completeness: RecipeCompleteness | null;
  image_file: string | null;
  image_source: RecipeImageSource | null;
}

function coerceIngredient(raw: { item: string; amount: unknown }): Ingredient {
  if (typeof raw.amount === 'string') {
    return { item: raw.item, amount: parseAmountString(raw.amount) };
  }
  return raw as Ingredient;
}

function parseRecipe(row: RecipeRow): Recipe {
  const rawIngredients = JSON.parse(row.ingredients_json);
  return {
    ...row,
    ingredients: rawIngredients.map(coerceIngredient),
    method_steps: JSON.parse(row.method_steps_json),
    is_favourite: row.is_favourite === 1,
    notes: row.notes ?? null,
  };
}

export function useRecipes() {
  const db = useDb();
  const { planVersion, bumpPlanVersion } = usePlanVersion();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    db.getAllAsync<RecipeRow>('SELECT * FROM recipes ORDER BY meal_type, title')
      .then((rows) => { setRecipes(rows.map(parseRecipe)); setLoading(false); });
  }, [planVersion]);

  async function getById(id: string): Promise<Recipe | null> {
    const row = await db.getFirstAsync<RecipeRow>('SELECT * FROM recipes WHERE id = ?', [id]);
    return row ? parseRecipe(row) : null;
  }

  async function updateNotes(recipeId: string, notes: string | null): Promise<void> {
    await db.runAsync(
      'UPDATE recipes SET notes = ? WHERE id = ?',
      [notes, recipeId],
    );
    bumpPlanVersion();
  }

  // Changing serves at cook time re-divides a fixed pot: ingredient amounts stay
  // put, per-serve numbers move. `rollupMacros` derives per-serve from the tagged
  // ingredients, but an untagged recipe falls back to the stored per-serve columns —
  // so those get rescaled here too, or they'd sit stale and wrong.
  async function updateServings(recipeId: string, servings: number): Promise<void> {
    const next = Math.max(1, Math.round(servings));
    const row = await db.getFirstAsync<RecipeRow>(
      'SELECT servings, calories_per_serve, protein_per_serve_g FROM recipes WHERE id = ?',
      [recipeId],
    );
    if (!row || row.servings === next) return;

    const ratio = row.servings > 0 ? row.servings / next : 1;
    await db.runAsync(
      'UPDATE recipes SET servings = ?, calories_per_serve = ?, protein_per_serve_g = ? WHERE id = ?',
      [
        next,
        Math.round(row.calories_per_serve * ratio),
        Math.round(row.protein_per_serve_g * ratio),
        recipeId,
      ],
    );
    // Re-dividing a recipe changes what one serve means, so a self-built plan
    // wanting N serves now needs a different amount of it.
    await reDeriveActivePlan(db);
    bumpPlanVersion();
  }

  // The user's own picture wins over any imported one, so it is marked 'user'.
  async function setImage(recipeId: string, sourceUri: string): Promise<void> {
    const old = await db.getFirstAsync<{ image_file: string | null }>(
      'SELECT image_file FROM recipes WHERE id = ?', [recipeId]);
    const stored = await storeRecipeImage(sourceUri, recipeId);
    try {
      await db.runAsync(
        `UPDATE recipes SET image_file = ?, image_source = 'user' WHERE id = ?`,
        [stored, recipeId],
      );
    } catch (e) {
      await deleteRecipeImage(stored).catch(() => {});
      throw e;
    }
    await deleteRecipeImage(old?.image_file ?? null).catch(() => {});
    bumpPlanVersion();
  }

  // Also forgets image_url, so importing the same URL again downloads the picture again.
  async function removeImage(recipeId: string): Promise<void> {
    const old = await db.getFirstAsync<{ image_file: string | null }>(
      'SELECT image_file FROM recipes WHERE id = ?', [recipeId]);
    await db.runAsync(
      'UPDATE recipes SET image_file = NULL, image_source = NULL, image_url = NULL WHERE id = ?',
      [recipeId],
    );
    await deleteRecipeImage(old?.image_file ?? null).catch(() => {});
    bumpPlanVersion();
  }

  // Only the active plan lets go of the recipe; older plans keep their row and show "Deleted recipe".
  async function deleteRecipe(recipeId: string): Promise<void> {
    const old = await db.getFirstAsync<{ image_file: string | null }>(
      'SELECT image_file FROM recipes WHERE id = ?', [recipeId]);
    await db.runAsync('BEGIN');
    try {
      await db.runAsync(
        `DELETE FROM plan_recipes
          WHERE recipe_id = ? AND plan_id IN (SELECT id FROM weekly_plans WHERE is_active = 1)`,
        [recipeId],
      );
      await db.runAsync('DELETE FROM recipes WHERE id = ?', [recipeId]);
      await reDeriveActivePlan(db);
      await db.runAsync('COMMIT');
    } catch (e) {
      await db.runAsync('ROLLBACK');
      throw e;
    }
    await deleteRecipeImage(old?.image_file ?? null).catch(() => {});
    bumpPlanVersion();
  }

  return {
    recipes, loading, getById, updateNotes, updateServings, setImage, removeImage, deleteRecipe,
  };
}
