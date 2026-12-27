import type { SQLiteDatabase } from 'expo-sqlite';
import { SCHEMA_SQL } from './schema';
import { generateId } from '../uuid';
import { ItemKey } from '../catalog/itemKey';

/**
 * Bring the schema up to date.
 *
 * Returns the `user_version` it found, so the caller can do follow-up work that
 * belongs to another context — v8 needs the active plan re-derived, and
 * Planning is not the migration's to call.
 */
export async function runMigrations(db: SQLiteDatabase): Promise<{ fromVersion: number }> {
  await db.execAsync(SCHEMA_SQL);

  const rows = await db.getAllAsync<{ user_version: number }>('PRAGMA user_version');
  const version = rows[0]?.user_version ?? 0;

  if (version < 1) {
    // Drop columns removed from shopping_items.
    // try/catch handles fresh installs where columns were never created.
    try {
      await db.execAsync('ALTER TABLE shopping_items DROP COLUMN actual_price');
    } catch {}
    try {
      await db.execAsync('ALTER TABLE shopping_items DROP COLUMN store');
    } catch {}
    await db.execAsync('PRAGMA user_version = 1');
  }

  if (version < 2) {
    // v2 originally introduced food_nutrition + ingredient_nutrition_link. Both
    // tables were removed in the v6 products refactor; this block remains as a
    // version marker for installs that linger at v1.
    await db.execAsync('PRAGMA user_version = 2');
  }

  if (version < 3) {
    // Drop the unused price_history table
    try { await db.execAsync('DROP TABLE IF EXISTS price_history'); } catch {}

    // Detect if the live purchase_history table still has the legacy `store` column.
    // Fresh installs already have the new schema, so we skip the rebuild.
    const cols = await db.getAllAsync<{ name: string }>(
      "PRAGMA table_info(purchase_history)",
    );
    const hasLegacyStore = cols.some(c => c.name === 'store');

    if (hasLegacyStore) {
      // Create the new purchase_history schema (store_id, nullable plan_id)
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS purchase_history_v3 (
          id           TEXT PRIMARY KEY,
          plan_id      TEXT REFERENCES weekly_plans(id),
          item_name    TEXT NOT NULL,
          store_id     TEXT REFERENCES stores(id),
          brand        TEXT,
          product_name TEXT,
          qty_amount   REAL,
          qty_unit     TEXT CHECK (qty_unit IN ('g', 'kg', 'mL', 'L', 'units')),
          price        REAL,
          is_sale      INTEGER NOT NULL DEFAULT 0,
          barcode      TEXT,
          purchased_at TEXT NOT NULL
        )
      `);

      // Migrate existing rows — map free-text store names to stores.id
      const existing = await db.getAllAsync<{
        id: string; plan_id: string; item_name: string; store: string;
        brand: string | null; product_name: string | null;
        qty_amount: number | null; qty_unit: string | null;
        price: number | null; is_sale: number; barcode: string | null;
        purchased_at: string;
      }>('SELECT * FROM purchase_history');

      if (existing.length > 0) {
        const existingStores = await db.getAllAsync<{ id: string; chain: string }>(
          'SELECT id, chain FROM stores',
        );
        const storeMap = new Map<string, string>();
        for (const s of existingStores) {
          storeMap.set(s.chain.toLowerCase(), s.id);
        }

        // Create missing store entries for any unrecognised store names
        const distinctStoreNames = [...new Set(existing.map(r => r.store))];
        for (const name of distinctStoreNames) {
          const key = name.toLowerCase();
          if (!storeMap.has(key)) {
            const id = generateId();
            await db.runAsync(
              'INSERT INTO stores (id, chain, branch, created_at) VALUES (?, ?, ?, ?)',
              [id, name, '', new Date().toISOString()],
            );
            storeMap.set(key, id);
          }
        }

        // Copy rows to new table
        for (const row of existing) {
          const storeId = storeMap.get(row.store.toLowerCase()) ?? null;
          await db.runAsync(
            `INSERT INTO purchase_history_v3
               (id, plan_id, item_name, store_id, brand, product_name,
                qty_amount, qty_unit, price, is_sale, barcode, purchased_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [row.id, row.plan_id, row.item_name, storeId,
             row.brand, row.product_name, row.qty_amount, row.qty_unit,
             row.price, row.is_sale, row.barcode, row.purchased_at],
          );
        }
      }

      await db.execAsync('DROP TABLE IF EXISTS purchase_history');
      await db.execAsync('ALTER TABLE purchase_history_v3 RENAME TO purchase_history');
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_purchase_history_item_name
          ON purchase_history(item_name);
        CREATE INDEX IF NOT EXISTS idx_purchase_history_barcode
          ON purchase_history(barcode);
      `);
    }

    await db.execAsync('PRAGMA user_version = 3');
  }

  if (version < 4) {
    // Fresh installs already get the column via SCHEMA_SQL — the ALTER is wrapped
    // in try/catch so re-running on a fresh DB is a no-op.
    try {
      await db.execAsync(
        "ALTER TABLE purchase_history ADD COLUMN status TEXT NOT NULL DEFAULT 'confirmed'"
      );
    } catch {}
    await db.execAsync('PRAGMA user_version = 4');
  }

  if (version < 5) {
    // Fresh installs already get the column via SCHEMA_SQL — the ALTER is wrapped
    // in try/catch so re-running on a fresh DB is a no-op.
    try {
      await db.execAsync('ALTER TABLE recipes ADD COLUMN notes TEXT');
    } catch {}
    await db.execAsync('PRAGMA user_version = 5');
  }

  if (version < 6) {
    await db.execAsync('PRAGMA user_version = 6');
  }

  if (version < 7) {
    // Fresh installs already get these via SCHEMA_SQL — try/catch makes the
    // ALTERs no-ops there. `source` MUST carry a DEFAULT: restoring a 2.0
    // backup supplies no value for it, and a NOT NULL column without a default
    // aborts the whole restore transaction.
    try {
      await db.execAsync(
        "ALTER TABLE weekly_plans ADD COLUMN source TEXT NOT NULL DEFAULT 'imported'"
      );
    } catch {}
    try {
      await db.execAsync('ALTER TABLE shopping_items ADD COLUMN item_key TEXT');
    } catch {}
    try {
      await db.execAsync('ALTER TABLE shopping_items ADD COLUMN planned_qty TEXT');
    } catch {}
    // Must come after the ALTERs, and so cannot live in SCHEMA_SQL: that runs
    // before any of this, and on an upgrading install item_key would not yet
    // exist. Fresh installs reach here too — version starts at 0.
    await db.execAsync(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_shopping_item_key
         ON shopping_items(plan_id, item_key) WHERE item_key IS NOT NULL`,
    );
    await db.execAsync('PRAGMA user_version = 7');
  }

  if (version < 8) {
    // Recipe provenance and thumbnails. All nullable; fresh installs get them
    // via SCHEMA_SQL, so the ALTERs are no-ops there.
    for (const col of [
      'source_url', 'creator', 'completeness', 'image_file', 'image_source', 'image_url',
    ]) {
      try {
        await db.execAsync(`ALTER TABLE recipes ADD COLUMN ${col} TEXT`);
      } catch {}
    }
    await rewriteProductKeys(db);
    await db.execAsync('PRAGMA user_version = 8');
  }

  return { fromVersion: version };
}

const PRODUCT_PREFIX = 'product:';

interface DerivedRow {
  id: string;
  plan_id: string;
  item_key: string;
  name: string;
  is_checked: number | null;
}

/**
 * v8: shopping lines merge on the generic name, so `product:<id>` keys become
 * `name:<normalised item_name>`. Two products with one item_name now share a
 * key, so rewritten rows can collide with each other or with a row already on
 * that key.
 *
 * Losers are deleted before any key is written: `item_category_map.item_key`
 * is a primary key, and `idx_shopping_item_key` is unique per plan.
 *
 * Also run by backup restore: a 2.0/2.1 backup brings `product:` keys back
 * into a database that is already at v8. A no-op when there are none.
 */
export async function rewriteProductKeys(db: SQLiteDatabase): Promise<void> {
  const products = await db.getAllAsync<{ id: string; item_name: string }>(
    'SELECT id, item_name FROM products',
  );
  // Blank names count as absent, as in ItemKey.genericName.
  const genericById = new Map(products.map((p) => [p.id, p.item_name.trim()]));
  const genericKey = (key: string): ItemKey | null => {
    const name = genericById.get(key.slice(PRODUCT_PREFIX.length));
    return name ? ItemKey.fromName(name) : null;
  };

  // Learned categories. On a collision the most recent updated_at wins,
  // including against a row already on the name key. A key whose product is
  // gone or has no item_name is dropped: there is no name to carry it to.
  const learned = await db.getAllAsync<{ item_key: string; category: string; updated_at: string }>(
    "SELECT item_key, category, updated_at FROM item_category_map WHERE item_key LIKE 'product:%'",
  );
  const newest = new Map<string, { category: string; updated_at: string }>();
  for (const r of learned) {
    const key = genericKey(r.item_key);
    if (!key) continue;
    const prev = newest.get(key);
    if (!prev || r.updated_at > prev.updated_at) newest.set(key, r);
  }
  await db.runAsync("DELETE FROM item_category_map WHERE item_key LIKE 'product:%'");
  for (const [key, r] of newest) {
    await db.runAsync(
      `INSERT INTO item_category_map (item_key, category, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(item_key) DO UPDATE
           SET category = excluded.category, updated_at = excluded.updated_at
           WHERE excluded.updated_at > item_category_map.updated_at`,
      [key, r.category, r.updated_at],
    );
  }

  // Derived shopping lines. A key whose product is gone falls back to the
  // row's own name. Where rows collide within a plan, one survives: an
  // unchecked row before a checked one (re-derivation keeps its qty current),
  // then one already on the key, then the oldest. Quantities are not summed —
  // the re-derivation after migrating rebuilds them.
  const derived = await db.getAllAsync<DerivedRow>(
    `SELECT id, plan_id, item_key, name, is_checked FROM shopping_items
      WHERE item_key IS NOT NULL ORDER BY rowid`,
  );
  const groups = new Map<string, { row: DerivedRow; key: string }[]>();
  for (const row of derived) {
    const key = row.item_key.startsWith(PRODUCT_PREFIX)
      ? (genericKey(row.item_key) ?? ItemKey.fromName(row.name))
      : row.item_key;
    const groupId = `${row.plan_id}\u0000${key}`;
    const group = groups.get(groupId) ?? [];
    group.push({ row, key });
    groups.set(groupId, group);
  }

  const deletes: string[] = [];
  const updates: [string, string][] = [];
  for (const group of groups.values()) {
    if (!group.some(({ row }) => row.item_key.startsWith(PRODUCT_PREFIX))) continue;
    const [keep, ...drop] = [...group].sort((a, b) =>
      (a.row.is_checked ? 1 : 0) - (b.row.is_checked ? 1 : 0) ||
      Number(b.row.item_key === b.key) - Number(a.row.item_key === a.key));
    deletes.push(...drop.map(({ row }) => row.id));
    if (keep.row.item_key !== keep.key) updates.push([keep.key, keep.row.id]);
  }
  for (const id of deletes) {
    await db.runAsync('DELETE FROM shopping_items WHERE id = ?', [id]);
  }
  for (const [key, id] of updates) {
    await db.runAsync('UPDATE shopping_items SET item_key = ? WHERE id = ?', [key, id]);
  }
}
