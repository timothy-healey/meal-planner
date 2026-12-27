import type { MealPlan } from '../../meal_plan.types';
import type { RecipeRow, WeeklyPlanRow, ShoppingItemRow } from '../../types/db';
import { toRecipeRow, type RecipeInput } from './recipe';

interface TransformResult {
  weeklyPlan: WeeklyPlanRow;
  recipes: RecipeRow[];
  shoppingItems: ShoppingItemRow[];
}

type MealPlanInput = Omit<MealPlan, 'recipes'> & { recipes: RecipeInput[] };

export function transformPlan(plan: MealPlanInput): TransformResult {
  const now = new Date().toISOString();

  const weeklyPlan: WeeklyPlanRow = {
    id: plan.meta.week_starting,
    week_starting: plan.meta.week_starting,
    is_active: 1,
    meta_json: JSON.stringify(plan.meta),
    strategy_json: JSON.stringify(plan.strategy),
    days_json: JSON.stringify(plan.meal_plan),
    batch_plan_json: JSON.stringify(plan.sunday_batch_plan),
    created_at: now,
    source: 'imported',
  };

  const recipes: RecipeRow[] = plan.recipes.map((r) => toRecipeRow(r, now));

  const shoppingItems: ShoppingItemRow[] = plan.shopping_list.categories.flatMap(
    (cat, catIdx) =>
      cat.items.map((item, itemIdx) => ({
        id: `${plan.meta.week_starting}_${catIdx}_${itemIdx}`,
        plan_id: plan.meta.week_starting,
        category: cat.name,
        category_order: catIdx,
        item_order: itemIdx,
        name: item.item,
        qty: item.qty,
        estimated_price: item.price,
        is_oneoff: cat.is_oneoff ? 1 : 0,
        note: item.note || null,
        is_checked: 0,
        // Imported rows are authored by Claude, not projected from recipes.
        item_key: null,
        planned_qty: null,
      }))
  );

  return { weeklyPlan, recipes, shoppingItems };
}
