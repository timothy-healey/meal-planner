import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import { usePlan } from './usePlan';
import { usePlanRecipes } from './usePlanRecipes';
import { useShoppingItems } from './useShoppingItems';
import { thisSunday } from './useBuildPlan';
import { describeOutgoingWork } from '../lib/plan/replaceWarning';

/**
 * Put a recipe in the plan, or take it out, from anywhere one can be read.
 *
 * With no plan the first recipe starts one. An imported plan has a fixed schedule and no recipe
 * list to add to, so that asks before starting a new plan in its place.
 */
export function useAddToPlan() {
  const { plan, loading, createSelfBuiltPlan } = usePlan();
  const planId = plan?.row.source === 'self_built' ? plan.row.id : null;
  const { rows, loading: rowsLoading, addRecipes, removeRecipe } = usePlanRecipes(planId);
  const { items } = useShoppingItems(plan?.row.id ?? null);
  // Shared by quick taps, so two of them can't start two plans.
  const starting = useRef<Promise<string> | null>(null);
  useEffect(() => { if (planId) starting.current = null; }, [planId]);

  // Stays true: reading a plan just started mustn't send the page back to its placeholder.
  const ready = useRef(false);
  if (!loading && !rowsLoading) ready.current = true;

  const inPlan = useMemo(() => new Set(rows.map((r) => r.recipe_id)), [rows]);
  const totalServes = rows.reduce((sum, r) => sum + r.target_serves, 0);

  const add = useCallback((recipe: { id: string; servings: number }) => {
    const go = async () => {
      let target = planId;
      if (!target) {
        starting.current ??= createSelfBuiltPlan(thisSunday());
        try {
          target = await starting.current;
        } catch (e) {
          starting.current = null;
          throw e;
        }
      }
      await addRecipes([{ recipeId: recipe.id, targetServes: recipe.servings }], target);
    };
    const run = () => { go().catch(() => Alert.alert("Couldn't add that recipe.")); };

    if (!plan || planId || starting.current) { run(); return; }
    const stranded = describeOutgoingWork(items);
    Alert.alert(
      'Start a new plan?',
      `Your current plan was imported, so recipes can't be added to it.${stranded ? ` ${stranded}` : ''}`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Start new plan', onPress: run }],
    );
  }, [plan, planId, items, addRecipes, createSelfBuiltPlan]);

  const remove = useCallback((recipeId: string) => {
    removeRecipe(recipeId).catch(() => Alert.alert("Couldn't remove that recipe."));
  }, [removeRecipe]);

  /** False until the plan is read; adding before then could replace it. */
  return { ready: ready.current, inPlan, totalServes, add, remove };
}
