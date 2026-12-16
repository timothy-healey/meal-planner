import { useCallback, useState } from 'react';
import { useDb, usePlanVersion } from '../providers/DatabaseProvider';
import { validatePlan, ValidationError } from '../lib/import/validate';
import { transformPlan } from '../lib/import/transform';
import { readPickedJson } from '../lib/import/readPickedJson';
import { upsertRecipes } from '../lib/import/upsertRecipes';
import { fetchRecipeImages, type ImageRequest } from '../lib/recipes/images';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { MealPlan } from '../meal_plan.types';

export type ImportStatus =
  | { type: 'idle' }
  | { type: 'loading'; message?: string }
  | { type: 'success'; message: string }
  | { type: 'error'; message: string };

/**
 * After an import commits: downloads the pictures its recipes name, showing `message` meanwhile,
 * and returns `message` with a note of any that failed, plus how many were saved.
 * Never throws: the import already succeeded.
 */
export async function fetchImportedPictures(
  db: SQLiteDatabase,
  recipes: readonly { id: string; image_url?: unknown }[],
  message: string,
  setStatus: (status: ImportStatus) => void,
): Promise<{ message: string; saved: number }> {
  const requests: ImageRequest[] = recipes.flatMap((r) =>
    typeof r.image_url === 'string' && r.image_url.trim()
      ? [{ recipeId: r.id, imageUrl: r.image_url.trim() }]
      : [],
  );
  if (requests.length === 0) return { message, saved: 0 };

  const sentence = message.endsWith('.') ? message : `${message}.`;
  setStatus({ type: 'loading', message: `${sentence} Fetching pictures…` });
  try {
    const { saved, failed } = await fetchRecipeImages(db, requests);
    if (failed === 0) return { message, saved };
    return { message: `${sentence} ${failed} picture${failed === 1 ? '' : 's'} couldn't be downloaded.`, saved };
  } catch (e) {
    console.warn('Fetching recipe pictures after import failed', e);
    return { message, saved: 0 };
  }
}

export function useImport(onSuccess?: () => void) {
  const db = useDb();
  const { bumpPlanVersion } = usePlanVersion();
  const [status, setStatus] = useState<ImportStatus>({ type: 'idle' });

  const importPlan = useCallback(async () => {
    setStatus({ type: 'loading' });

    // 1. Pick, read + parse
    let data: unknown;
    try {
      data = await readPickedJson();
    } catch (e) {
      setStatus({ type: 'error', message: (e as Error).message });
      return;
    }
    if (data === 'cancelled') { setStatus({ type: 'idle' }); return; }

    // 3. Validate
    try {
      validatePlan(data);
    } catch (e) {
      if (e instanceof ValidationError) {
        setStatus({ type: 'error', message: e.message });
      } else {
        setStatus({ type: 'error', message: 'Unexpected validation error' });
      }
      return;
    }

    // 4. Transform + upsert
    const plan = data as MealPlan;
    const { weeklyPlan, recipes, shoppingItems } = transformPlan(plan);

    try {
      await db.runAsync('BEGIN');

      // Deactivate all plans
      await db.runAsync('UPDATE weekly_plans SET is_active = 0');

      // Upsert recipes (never overwrites favourite, notes, created_at or images)
      await upsertRecipes(db, recipes);

      // Insert weekly plan
      await db.runAsync(
        `INSERT OR REPLACE INTO weekly_plans
           (id,week_starting,is_active,meta_json,strategy_json,days_json,batch_plan_json,created_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        [weeklyPlan.id, weeklyPlan.week_starting, 1, weeklyPlan.meta_json,
         weeklyPlan.strategy_json, weeklyPlan.days_json, weeklyPlan.batch_plan_json,
         weeklyPlan.created_at]
      );

      // Delete + re-insert shopping items
      await db.runAsync('DELETE FROM shopping_items WHERE plan_id = ?', [weeklyPlan.id]);
      for (const item of shoppingItems) {
        await db.runAsync(
          `INSERT INTO shopping_items
             (id,plan_id,category,category_order,item_order,name,qty,estimated_price,
              is_oneoff,note,is_checked)
           VALUES (?,?,?,?,?,?,?,?,?,?,0)`,
          [item.id, item.plan_id, item.category, item.category_order, item.item_order,
           item.name, item.qty, item.estimated_price, item.is_oneoff, item.note]
        );
      }

      await db.runAsync('COMMIT');
      bumpPlanVersion();
    } catch (e) {
      await db.runAsync('ROLLBACK');
      setStatus({ type: 'error', message: 'Database error — please try again' });
      return;
    }

    const itemCount = shoppingItems.length;
    const recipeCount = recipes.length;
    const { message, saved } = await fetchImportedPictures(
      db, plan.recipes, `Plan loaded — ${itemCount} items, ${recipeCount} recipes`, setStatus);
    if (saved > 0) bumpPlanVersion(); // so screens show the new pictures
    setStatus({ type: 'success', message });
    onSuccess?.();
  }, [db, bumpPlanVersion, onSuccess]);

  return { importPlan, status };
}
