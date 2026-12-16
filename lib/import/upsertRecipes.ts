import type { SQLiteDatabase } from 'expo-sqlite';
import type { Ingredient } from '../../meal_plan.types';
import type { RecipeRow } from '../../types/db';
import { carryItemNames } from './recipe';

export interface UpsertResult {
  added: string[];
  updated: string[];
}

/**
 * Inserts new recipes and updates existing ones. Never overwrites is_favourite, notes,
 * created_at or the image columns; missing provenance keeps the stored value.
 * Runs inside the caller's transaction: does not BEGIN or COMMIT itself.
 */
export async function upsertRecipes(db: SQLiteDatabase, rows: RecipeRow[]): Promise<UpsertResult> {
  const result: UpsertResult = { added: [], updated: [] };
  if (rows.length === 0) return result;

  const ids = rows.map((r) => r.id);
  const stored = await db.getAllAsync<{ id: string; ingredients_json: string }>(
    `SELECT id, ingredients_json FROM recipes WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids
  );
  const storedById = new Map(stored.map((s) => [s.id, s.ingredients_json]));

  for (const r of rows) {
    const storedJson = storedById.get(r.id);
    if (storedJson === undefined) {
      await db.runAsync(
        `INSERT INTO recipes (id,title,meal_type,servings,calories_per_serve,protein_per_serve_g,
          cook_method,prep_minutes,cook_minutes,ingredients_json,method_steps_json,is_favourite,
          source,notes,created_at,source_url,creator,completeness,image_file,image_source,image_url)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [r.id, r.title, r.meal_type, r.servings, r.calories_per_serve, r.protein_per_serve_g,
         r.cook_method, r.prep_minutes, r.cook_minutes, r.ingredients_json, r.method_steps_json,
         r.is_favourite, r.source, r.notes, r.created_at, r.source_url, r.creator,
         r.completeness, r.image_file, r.image_source, r.image_url]
      );
      // A repeat of this id in the same batch now takes the UPDATE path: the last copy wins.
      storedById.set(r.id, r.ingredients_json);
      result.added.push(r.id);
    } else {
      let ingredientsJson = r.ingredients_json;
      try {
        const carried = carryItemNames(
          JSON.parse(r.ingredients_json) as Ingredient[],
          JSON.parse(storedJson) as Ingredient[]
        );
        ingredientsJson = JSON.stringify(carried);
      } catch {
        // Unparseable stored ingredients: write the incoming ones as they are.
      }
      await db.runAsync(
        `UPDATE recipes SET title=?, meal_type=?, servings=?, calories_per_serve=?,
           protein_per_serve_g=?, cook_method=?, prep_minutes=?, cook_minutes=?,
           ingredients_json=?, method_steps_json=?,
           source_url=COALESCE(?, source_url), creator=COALESCE(?, creator),
           completeness=COALESCE(?, completeness)
         WHERE id=?`,
        [r.title, r.meal_type, r.servings, r.calories_per_serve, r.protein_per_serve_g,
         r.cook_method, r.prep_minutes, r.cook_minutes, ingredientsJson, r.method_steps_json,
         r.source_url, r.creator, r.completeness, r.id]
      );
      result.updated.push(r.id);
    }
  }
  return result;
}
