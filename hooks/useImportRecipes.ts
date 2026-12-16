import { useCallback, useState } from 'react';
import { useDb, usePlanVersion } from '../providers/DatabaseProvider';
import { ValidationError } from '../lib/import/validate';
import { validateRecipeLibrary } from '../lib/import/validateLibrary';
import { toRecipeRow, type RecipeInput } from '../lib/import/recipe';
import { upsertRecipes } from '../lib/import/upsertRecipes';
import { readPickedJson } from '../lib/import/readPickedJson';
import { reDeriveActivePlan } from '../lib/plan/reDeriveActivePlan';
import type { ImportStatus } from './useImport';

const plural = (n: number) => `${n} recipe${n === 1 ? '' : 's'}`;

// Task 8 replaces this with the real image fetch.
function fetchRecipeImagesLater(_requests: { recipeId: string; imageUrl: string }[]): void {}

/** Imports a recipes-only file. Never touches the active plan or shopping list, bar re-deriving. */
export function useImportRecipes(onSuccess?: () => void) {
  const db = useDb();
  const { bumpPlanVersion } = usePlanVersion();
  const [status, setStatus] = useState<ImportStatus>({ type: 'idle' });

  const importRecipes = useCallback(async () => {
    setStatus({ type: 'loading' });

    let data: unknown;
    try {
      data = await readPickedJson();
    } catch (e) {
      setStatus({ type: 'error', message: (e as Error).message });
      return;
    }
    if (data === 'cancelled') { setStatus({ type: 'idle' }); return; }

    // Before BEGIN: an invalid file never opens a transaction.
    try {
      validateRecipeLibrary(data);
    } catch (e) {
      setStatus({
        type: 'error',
        message: e instanceof ValidationError ? e.message : 'Unexpected validation error',
      });
      return;
    }

    const incoming = data.recipes as RecipeInput[];
    const now = new Date().toISOString();
    const rows = incoming.map((r) => toRecipeRow(r, now));

    let result;
    try {
      await db.runAsync('BEGIN');
      result = await upsertRecipes(db, rows);
      await db.runAsync('COMMIT');
    } catch {
      try { await db.runAsync('ROLLBACK'); } catch { /* nothing left to undo */ }
      setStatus({ type: 'error', message: 'Database error — please try again' });
      return;
    }

    // The data is committed: nothing below may stop the result being reported.
    // The plan list is derived from recipe ingredients, so changed ones in the plan need re-deriving.
    try {
      if (result.updated.length > 0) {
        const inPlan = await db.getFirstAsync(
          `SELECT 1 FROM plan_recipes pr JOIN weekly_plans wp ON wp.id = pr.plan_id
            WHERE wp.is_active = 1 AND pr.recipe_id IN (${result.updated.map(() => '?').join(',')})
            LIMIT 1`,
          result.updated,
        );
        if (inPlan) await reDeriveActivePlan(db);
      }
    } catch (e) {
      console.warn('Re-deriving the active plan after recipe import failed', e);
    }
    bumpPlanVersion();

    const imageRequests = incoming.flatMap((r) =>
      typeof r.image_url === 'string' && r.image_url.trim()
        ? [{ recipeId: r.id, imageUrl: r.image_url.trim() }]
        : [],
    );
    fetchRecipeImagesLater(imageRequests);

    setStatus({
      type: 'success',
      message: `Added ${plural(result.added.length)}, updated ${result.updated.length}.`,
    });
    onSuccess?.();
  }, [db, bumpPlanVersion, onSuccess]);

  return { importRecipes, status };
}
