import type { SQLiteDatabase } from 'expo-sqlite';
import type { Ingredient, LibraryRecipe } from '../meal_plan.types';
import type { RecipeRow } from '../types/db';
import { normaliseItemName } from './catalog/normalise';

interface NutritionPayload {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

interface PurchaseEntry {
  item: string;
  brand: string | null;
  product: string | null;
  product_id: string | null;
  store: string;
  qty: string | null;
  price: number | null;
  is_sale: boolean;
  barcode: string | null;
  nutrition_basis?: string;
  nutrition?: NutritionPayload;
}

/** The library in recipe-library shape: no pictures, favourites or bookkeeping; unknown optionals left out. */
function toLibraryRecipe(r: RecipeRow): LibraryRecipe {
  const out: LibraryRecipe = {
    id: r.id,
    title: r.title,
    meal_type: r.meal_type,
    servings: r.servings,
    calories_per_serve: r.calories_per_serve,
    protein_per_serve_g: r.protein_per_serve_g,
    cook_method: r.cook_method,
    prep_minutes: r.prep_minutes,
    cook_minutes: r.cook_minutes,
    ingredients: JSON.parse(r.ingredients_json) as Ingredient[],
    method_steps: JSON.parse(r.method_steps_json) as string[],
  };
  if (r.source_url) out.source_url = r.source_url;
  if (r.creator) out.creator = r.creator;
  if (r.completeness) out.completeness = r.completeness;
  if (r.notes) out.notes = r.notes;
  return out;
}

/** Distinct generic names, one per Catalog comparison key, keeping the first spelling seen, sorted by key. */
function distinctItemNames(names: Iterable<string | null | undefined>): string[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const key = normaliseItemName(name);
    if (key && !byKey.has(key)) byKey.set(key, name);
  }
  return [...byKey.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, name]) => name);
}

export async function buildClaudeContext(db: SQLiteDatabase, planId: string | null): Promise<string> {
  const plan = await db.getFirstAsync<{ week_starting: string }>(
    'SELECT week_starting FROM weekly_plans WHERE id = ?',
    [planId]
  );

  const purchases = await db.getAllAsync<{
    item_name: string;
    brand: string | null;
    product_name: string | null;
    product_id: string | null;
    store: string | null;
    qty_amount: number | null;
    qty_unit: string | null;
    price: number | null;
    is_sale: number;
    barcode: string | null;
  }>(
    `SELECT ph.item_name, p.brand AS brand, p.product_name AS product_name,
            ph.product_id, s.chain AS store,
            ph.qty_amount, ph.qty_unit, ph.price, ph.is_sale, ph.barcode
     FROM purchase_history ph
     LEFT JOIN stores s ON ph.store_id = s.id
     LEFT JOIN products p ON p.id = ph.product_id
     WHERE ph.plan_id = ? AND ph.status = 'confirmed' ORDER BY ph.purchased_at ASC`,
    [planId]
  );

  const entries: PurchaseEntry[] = [];

  for (const p of purchases) {
    const qty = p.qty_amount != null && p.qty_unit != null
      ? `${p.qty_amount}${p.qty_unit}`
      : null;

    const entry: PurchaseEntry = {
      item: p.item_name,
      brand: p.brand,
      product: p.product_name,
      product_id: p.product_id,
      store: p.store ?? '',
      qty,
      price: p.price,
      is_sale: p.is_sale === 1,
      barcode: p.barcode,
    };

    let nutrition: NutritionPayload | undefined;
    let basis: string | undefined;

    if (p.barcode) {
      const bn = await db.getFirstAsync<{
        cal_per_100g: number;
        protein_per_100g: number;
        carbs_per_100g: number;
        fat_per_100g: number;
      }>(
        `SELECT cal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g
         FROM barcode_nutrition WHERE barcode = ?`,
        [p.barcode]
      );
      if (bn) {
        nutrition = {
          calories: bn.cal_per_100g,
          protein_g: bn.protein_per_100g,
          carbs_g: bn.carbs_per_100g,
          fat_g: bn.fat_per_100g,
        };
        basis = 'per_100g';
      }
    }

    if (!nutrition && p.product_id) {
      const fn = await db.getFirstAsync<{
        basis: string;
        cal_per_basis: number;
        protein_per_basis: number;
        carbs_per_basis: number;
        fat_per_basis: number;
      }>(
        `SELECT basis, cal_per_basis, protein_per_basis, carbs_per_basis, fat_per_basis
         FROM products WHERE id = ? LIMIT 1`,
        [p.product_id]
      );
      if (fn) {
        nutrition = {
          calories: fn.cal_per_basis,
          protein_g: fn.protein_per_basis,
          carbs_g: fn.carbs_per_basis,
          fat_g: fn.fat_per_basis,
        };
        basis = fn.basis;
      }
    }

    if (nutrition) {
      entry.nutrition = nutrition;
      entry.nutrition_basis = basis;
    }

    entries.push(entry);
  }

  const recipeRows = await db.getAllAsync<RecipeRow>('SELECT * FROM recipes ORDER BY title');
  const recipes = recipeRows.map(toLibraryRecipe);
  const productNames = await db.getAllAsync<{ item_name: string }>(
    'SELECT DISTINCT item_name FROM products',
  );
  const item_names = distinctItemNames([
    ...recipes.flatMap((r) => r.ingredients.map((i) => i.item_name)),
    ...productNames.map((p) => p.item_name),
  ]);

  return JSON.stringify({
    generated_at: new Date().toISOString().split('T')[0],
    week_starting: plan?.week_starting ?? '',
    purchases: entries,
    item_names,
    recipes,
  }, null, 2);
}
