import type { Ingredient } from '../../meal_plan.types';
import { isNegligible } from '../recipes/negligible';
import type { MacroTotals } from '../rollupMacros';
import { findFood } from './findFood';
import { toGrams } from './grams';
import type { FoundFood } from './types';

export interface NutritionEstimate {
  /** Null when something that matters couldn't be counted: a part total can be far too low. */
  perServe: MacroTotals | null;
  /** Ingredients that stopped an estimate. */
  unknown: string[];
  /** Ingredients the estimate doesn't include, such as rice to serve. */
  leftOut: string[];
}

/** Amounts that mean "a bit extra", so the recipe still adds up without them. */
const EXTRA = /\b(?:serve|serving|taste|garnish|top|topping|sprinkle|brush|brushing|greas\w*|spray|optional|extra|needed|drizzle|pinch|splash|dash|squeeze|handful|fry|frying|cooking|bit)\b/i;
/** Fewer calories than this in 100 g and leaving some out makes no real difference. */
const LOW_CALORIE = 50;
/** More protein than this in 100 g and it's likely the main part of the meal. */
const MAIN_PROTEIN = 10;
/** An unknown ingredient this small doesn't stop an estimate. */
const SMALL_AMOUNT = 20;

/** Calories and macros per serve worked out from generic foods. */
export function estimateNutrition(ingredients: Pick<Ingredient, 'item' | 'amount'>[], servings: number): NutritionEstimate {
  const total = [0, 0, 0, 0];
  const unknown: string[] = [];
  const leftOut: string[] = [];
  let counted = false;

  for (const { item, amount } of ingredients) {
    if (isNegligible({ item, amount })) continue;
    const food = findFood(item);
    const grams = food && toGrams(amount, food, item);
    if (food && grams !== null) {
      food.per100g.forEach((n, i) => { total[i] += (n * grams) / 100; });
      counted = true;
    } else if (food && (food.trace || (food.per100g[0] < LOW_CALORIE && amount.kind === 'note'))) {
      continue;
    } else if (amount.kind === 'note' ? isExtra(item, amount.text, food) : isSmall(amount)) {
      leftOut.push(item);
    } else {
      unknown.push(item);
    }
  }

  if (!counted || unknown.length > 0 || servings < 1) return { perServe: null, unknown, leftOut };
  const [cal, protein_g, carbs_g, fat_g] = total.map((n) => Math.round(n / servings));
  return { perServe: { cal, protein_g, carbs_g, fat_g }, unknown, leftOut };
}

function isExtra(item: string, amount: string, food: FoundFood | null): boolean {
  if (EXTRA.test(amount) || /\b(?:extra|optional|garnish|to serve)\b/i.test(item)) return true;
  return !amount.trim() && (food === null || food.per100g[1] < MAIN_PROTEIN);
}

function isSmall(amount: Ingredient['amount']): boolean {
  return amount.kind === 'measured' && (amount.unit === 'g' || amount.unit === 'mL') && amount.value <= SMALL_AMOUNT;
}
