import { useCallback, useEffect, useState } from 'react';
import { useDb, usePlanVersion } from '../providers/DatabaseProvider';
import { generateId } from '../lib/uuid';
import type { PlanRecipeRow } from '../types/db';
import { reDeriveActivePlan } from '../lib/plan/reDeriveActivePlan';

// Adding is one tap per recipe now, so edits can overlap. Two rebuilds of the shopping list at once
// would each insert the same new lines, so every edit waits for the one before.
let lastEdit: Promise<unknown> = Promise.resolve();
function inTurn<T>(edit: () => Promise<T>): Promise<T> {
  const run = lastEdit.then(edit);
  lastEdit = run.catch(() => {});
  return run;
}

export function usePlanRecipes(planId: string | null) {
  const db = useDb();
  const { planVersion, bumpPlanVersion } = usePlanVersion();
  const [rows, setRows] = useState<PlanRecipeRow[]>([]);
  // Which plan `rows` belongs to, as the plan can arrive or change after the first read.
  const [loadedFor, setLoadedFor] = useState<string | null | undefined>(undefined);
  const loading = loadedFor !== planId;

  const load = useCallback(async () => {
    if (!planId) { setRows([]); setLoadedFor(null); return; }
    setRows(await db.getAllAsync<PlanRecipeRow>(
      'SELECT * FROM plan_recipes WHERE plan_id = ? ORDER BY sort_order',
      [planId],
    ));
    setLoadedFor(planId);
  }, [planId, db]);

  // planVersion: a recipe deleted from its own page also leaves this plan.
  useEffect(() => { load(); }, [load, planVersion]);

  /** Delegates — there is one derivation implementation, not two. */
  const derivePlanList = useCallback(async () => {
    await reDeriveActivePlan(db);
    bumpPlanVersion();
  }, [db, bumpPlanVersion]);

  const addRecipes = useCallback((
    picks: { recipeId: string; targetServes: number }[],
    forPlanId: string | null = planId,
  ) => inTurn(async () => {
    if (!forPlanId || picks.length === 0) return;
    // Read afresh: `rows` may predate an edit that was ahead of this one.
    const current = await db.getAllAsync<PlanRecipeRow>(
      'SELECT * FROM plan_recipes WHERE plan_id = ? ORDER BY sort_order', [forPlanId],
    );
    const first = current.length > 0 ? Math.max(...current.map((r) => r.sort_order)) + 1 : 0;
    // One already there keeps the serves it was given.
    const added = picks.filter((p) => !current.some((r) => r.recipe_id === p.recipeId));
    for (const [i, pick] of added.entries()) {
      await db.runAsync(
        `INSERT OR REPLACE INTO plan_recipes (id, plan_id, recipe_id, target_serves, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        [generateId(), forPlanId, pick.recipeId, Math.max(1, Math.round(pick.targetServes)), first + i],
      );
    }
    await load();
    await derivePlanList();
  }), [planId, db, load, derivePlanList]);

  const addRecipe = useCallback(
    (recipeId: string, targetServes: number) => addRecipes([{ recipeId, targetServes }]),
    [addRecipes],
  );

  const setServes = useCallback((recipeId: string, targetServes: number) => inTurn(async () => {
    if (!planId) return;
    await db.runAsync(
      'UPDATE plan_recipes SET target_serves = ? WHERE plan_id = ? AND recipe_id = ?',
      [Math.max(1, Math.round(targetServes)), planId, recipeId],
    );
    await load();
    await derivePlanList();
  }), [planId, db, load, derivePlanList]);

  const removeRecipe = useCallback((recipeId: string) => inTurn(async () => {
    if (!planId) return;
    await db.runAsync(
      'DELETE FROM plan_recipes WHERE plan_id = ? AND recipe_id = ?',
      [planId, recipeId],
    );
    await load();
    await derivePlanList();
  }), [planId, db, load, derivePlanList]);

  return { rows, loading, addRecipe, addRecipes, setServes, removeRecipe, derivePlanList, reload: load };
}
