import { useCallback, useEffect, useState } from 'react';
import { useDb, usePlanVersion } from '../providers/DatabaseProvider';
import { generateId } from '../lib/uuid';
import type { PlanRecipeRow } from '../types/db';
import { reDeriveActivePlan } from '../lib/plan/reDeriveActivePlan';

export function usePlanRecipes(planId: string | null) {
  const db = useDb();
  const { planVersion, bumpPlanVersion } = usePlanVersion();
  const [rows, setRows] = useState<PlanRecipeRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!planId) { setRows([]); setLoading(false); return; }
    setRows(await db.getAllAsync<PlanRecipeRow>(
      'SELECT * FROM plan_recipes WHERE plan_id = ? ORDER BY sort_order',
      [planId],
    ));
    setLoading(false);
  }, [planId, db]);

  // planVersion: a recipe deleted from its own page also leaves this plan.
  useEffect(() => { load(); }, [load, planVersion]);

  /** Delegates — there is one derivation implementation, not two. */
  const derivePlanList = useCallback(async () => {
    await reDeriveActivePlan(db);
    bumpPlanVersion();
  }, [db, bumpPlanVersion]);

  const addRecipes = useCallback(async (
    picks: { recipeId: string; targetServes: number }[],
  ) => {
    if (!planId || picks.length === 0) return;
    const first = rows.length > 0 ? Math.max(...rows.map((r) => r.sort_order)) + 1 : 0;
    for (const [i, pick] of picks.entries()) {
      await db.runAsync(
        `INSERT OR REPLACE INTO plan_recipes (id, plan_id, recipe_id, target_serves, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        [generateId(), planId, pick.recipeId, Math.max(1, Math.round(pick.targetServes)), first + i],
      );
    }
    await load();
    await derivePlanList();
  }, [planId, rows, db, load, derivePlanList]);

  const addRecipe = useCallback(
    (recipeId: string, targetServes: number) => addRecipes([{ recipeId, targetServes }]),
    [addRecipes],
  );

  const setServes = useCallback(async (recipeId: string, targetServes: number) => {
    if (!planId) return;
    await db.runAsync(
      'UPDATE plan_recipes SET target_serves = ? WHERE plan_id = ? AND recipe_id = ?',
      [Math.max(1, Math.round(targetServes)), planId, recipeId],
    );
    await load();
    await derivePlanList();
  }, [planId, db, load, derivePlanList]);

  const removeRecipe = useCallback(async (recipeId: string) => {
    if (!planId) return;
    await db.runAsync(
      'DELETE FROM plan_recipes WHERE plan_id = ? AND recipe_id = ?',
      [planId, recipeId],
    );
    await load();
    await derivePlanList();
  }, [planId, db, load, derivePlanList]);

  return { rows, loading, addRecipe, addRecipes, setServes, removeRecipe, derivePlanList, reload: load };
}
