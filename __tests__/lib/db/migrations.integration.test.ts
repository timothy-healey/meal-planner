import { DatabaseSync } from 'node:sqlite';
import { runMigrations, rewriteProductKeys } from '../../../lib/db/migrations';

/**
 * Executes the real migration SQL against a real SQLite database.
 *
 * The sibling unit test mocks `execAsync`, so it only ever asserts on the SQL
 * *string* — which is how a launch-blocking bug shipped: an index in SCHEMA_SQL
 * referenced a column the ALTERs had not added yet, and the mock happily
 * recorded it. Anything that depends on statements actually executing, in
 * order, belongs here.
 */
function adapter(db: InstanceType<typeof DatabaseSync>) {
  return {
    execAsync: async (sql: string) => { db.exec(sql); },
    getAllAsync: async (sql: string, params: unknown[] = []) =>
      db.prepare(sql).all(...(params as never[])),
    getFirstAsync: async (sql: string, params: unknown[] = []) =>
      db.prepare(sql).get(...(params as never[])) ?? null,
    runAsync: async (sql: string, params: unknown[] = []) => {
      db.prepare(sql).run(...(params as never[]));
    },
  };
}

function columns(db: InstanceType<typeof DatabaseSync>, table: string): string[] {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((r: any) => r.name);
}

function version(db: InstanceType<typeof DatabaseSync>): number {
  return (db.prepare('PRAGMA user_version').get() as any).user_version;
}

/** A v6 install: the tables as they were before this feature. */
function seedV6(db: InstanceType<typeof DatabaseSync>) {
  db.exec(`
    CREATE TABLE weekly_plans (
      id TEXT PRIMARY KEY, week_starting TEXT NOT NULL, is_active INTEGER DEFAULT 0,
      meta_json TEXT NOT NULL, strategy_json TEXT NOT NULL, days_json TEXT NOT NULL,
      batch_plan_json TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE shopping_items (
      id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, category TEXT NOT NULL,
      category_order INTEGER NOT NULL, item_order INTEGER NOT NULL,
      name TEXT NOT NULL, qty TEXT NOT NULL, estimated_price REAL NOT NULL,
      is_oneoff INTEGER DEFAULT 0, note TEXT, is_checked INTEGER DEFAULT 0);
    PRAGMA user_version = 6;
  `);
  db.prepare(`INSERT INTO weekly_plans
    (id, week_starting, is_active, meta_json, strategy_json, days_json, batch_plan_json, created_at)
    VALUES ('p1','2026-07-20',1,'{}','{}','[]','[]','2026-07-20')`).run();
  db.prepare(`INSERT INTO shopping_items
    (id, plan_id, category, category_order, item_order, name, qty, estimated_price)
    VALUES ('i1','p1','Fresh Produce',0,0,'Onion','2',1.5)`).run();
}

/** A v7 install: v6 plus the v7 columns, and a recipes table without the v8 ones. */
function seedV7(db: InstanceType<typeof DatabaseSync>) {
  seedV6(db);
  db.exec(`
    ALTER TABLE weekly_plans ADD COLUMN source TEXT NOT NULL DEFAULT 'imported';
    ALTER TABLE shopping_items ADD COLUMN item_key TEXT;
    ALTER TABLE shopping_items ADD COLUMN planned_qty TEXT;
    CREATE TABLE recipes (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, meal_type TEXT NOT NULL,
      servings INTEGER NOT NULL, calories_per_serve INTEGER NOT NULL,
      protein_per_serve_g INTEGER NOT NULL, cook_method TEXT NOT NULL,
      prep_minutes INTEGER NOT NULL, cook_minutes INTEGER NOT NULL,
      ingredients_json TEXT NOT NULL, method_steps_json TEXT NOT NULL,
      is_favourite INTEGER DEFAULT 0, source TEXT DEFAULT 'imported',
      notes TEXT, created_at TEXT NOT NULL);
    PRAGMA user_version = 7;
  `);
  db.prepare(`INSERT INTO recipes
    (id, title, meal_type, servings, calories_per_serve, protein_per_serve_g,
     cook_method, prep_minutes, cook_minutes, ingredients_json, method_steps_json, created_at)
    VALUES ('r1','Soup','dinner',2,300,20,'stove',5,20,'[]','[]','2026-07-20')`).run();
}

/**
 * v7 Catalog and shopping state keyed the old way, `product:<id>`. Two
 * products share a generic name; p9 no longer exists; p3's item_name is blank.
 */
function seedV7Keys(db: InstanceType<typeof DatabaseSync>) {
  db.exec(`
    CREATE TABLE products (
      id TEXT PRIMARY KEY, brand TEXT NOT NULL, product_name TEXT NOT NULL,
      item_name TEXT NOT NULL, basis TEXT NOT NULL DEFAULT 'per_100g',
      cal_per_basis REAL, protein_per_basis REAL, carbs_per_basis REAL,
      fat_per_basis REAL, updated_at TEXT NOT NULL, UNIQUE (brand, product_name));
    CREATE TABLE item_category_map (
      item_key TEXT PRIMARY KEY, category TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE UNIQUE INDEX idx_shopping_item_key
      ON shopping_items(plan_id, item_key) WHERE item_key IS NOT NULL;
  `);
  const product = db.prepare(`INSERT INTO products
    (id, brand, product_name, item_name, updated_at) VALUES (?, ?, ?, ?, '2026-01-01')`);
  product.run('p1', 'Coles', 'Breast fillets', 'Chicken breast');
  product.run('p2', 'Steggles', 'Frozen breast', 'Chicken breast');
  product.run('p3', 'Woolies', 'Mystery', '   ');

  const learn = db.prepare(
    'INSERT INTO item_category_map (item_key, category, updated_at) VALUES (?, ?, ?)');
  learn.run('product:p1', 'Meat & Poultry', '2026-01-01');
  learn.run('product:p2', 'Frozen', '2026-02-01');
  learn.run('product:p3', 'Pantry', '2026-03-01');
  learn.run('product:p9', 'Pantry', '2026-03-01');
  learn.run('name:onion', 'Fresh Produce', '2026-01-01');

  db.prepare(`INSERT INTO weekly_plans
    (id, week_starting, is_active, meta_json, strategy_json, days_json, batch_plan_json,
     created_at, source)
    VALUES ('w1','2026-12-14',1,'{}','{}','[]','[]','2026-12-14','self_built')`).run();
  const item = db.prepare(`INSERT INTO shopping_items
    (id, plan_id, category, category_order, item_order, name, qty, estimated_price,
     is_checked, item_key, planned_qty)
    VALUES (?, 'w1', 'Meat & Poultry', 0, 0, ?, '500 g', 0, ?, ?, '500 g')`);
  item.run('s1', 'Chicken breast', 1, 'product:p1');
  item.run('s2', 'Chicken breast', 0, 'product:p2');
  item.run('s3', 'Rice, jasmine', 0, 'product:p3');
  item.run('s4', 'Tuna (in springwater)', 0, 'product:p9');
  item.run('s5', 'Onion', 0, 'name:onion');
}

function rows(db: InstanceType<typeof DatabaseSync>, sql: string): any[] {
  return db.prepare(sql).all();
}

const V8_RECIPE_COLUMNS = [
  'source_url', 'creator', 'completeness', 'image_file', 'image_source', 'image_url',
];

describe('runMigrations against real SQLite', () => {
  it('v8 adds provenance and image columns to recipes', async () => {
    const db = new DatabaseSync(':memory:');
    seedV7(db);
    await runMigrations(adapter(db) as never);
    expect(columns(db, 'recipes')).toEqual(expect.arrayContaining(V8_RECIPE_COLUMNS));
    const row = db.prepare('SELECT * FROM recipes WHERE id = ?').get('r1') as any;
    for (const c of V8_RECIPE_COLUMNS) expect(row[c]).toBeNull();
    expect(version(db)).toBe(8);
  });

  it('v8 rewrites product keys to generic-name keys', async () => {
    const db = new DatabaseSync(':memory:');
    seedV7(db);
    seedV7Keys(db);
    await runMigrations(adapter(db) as never);

    // Learned categories: p1 and p2 collide, the later updated_at wins. A
    // missing product (p9) or a blank item_name (p3) has no generic name.
    expect(rows(db, 'SELECT item_key, category FROM item_category_map ORDER BY item_key'))
      .toEqual([
        { item_key: 'name:chicken breast', category: 'Frozen' },
        { item_key: 'name:onion', category: 'Fresh Produce' },
      ]);

    // Shopping lines: the unchecked duplicate survives; the rest fall back to
    // the row's own name.
    expect(rows(db, `SELECT id, item_key, is_checked FROM shopping_items
                      WHERE plan_id = 'w1' ORDER BY id`))
      .toEqual([
        { id: 's2', item_key: 'name:chicken breast', is_checked: 0 },
        { id: 's3', item_key: 'name:rice', is_checked: 0 },
        { id: 's4', item_key: 'name:tuna', is_checked: 0 },
        { id: 's5', item_key: 'name:onion', is_checked: 0 },
      ]);
    expect(rows(db, "SELECT 1 FROM shopping_items WHERE item_key LIKE 'product:%'"))
      .toHaveLength(0);
  });

  it('v8 keeps an existing name-keyed row when a product key collides with it', async () => {
    const db = new DatabaseSync(':memory:');
    seedV7(db);
    seedV7Keys(db);
    // An untagged "Chicken breast" ingredient was already on the list, and its
    // learned category is the newest of the three.
    db.prepare(`INSERT INTO item_category_map (item_key, category, updated_at)
                VALUES ('name:chicken breast', 'Deli', '2026-06-01')`).run();
    db.prepare(`INSERT INTO shopping_items
      (id, plan_id, category, category_order, item_order, name, qty, estimated_price,
       is_checked, item_key, planned_qty)
      VALUES ('s0', 'w1', 'Deli', 0, 0, 'Chicken breast', '200 g', 0, 0,
              'name:chicken breast', '200 g')`).run();
    await runMigrations(adapter(db) as never);

    expect(rows(db, `SELECT category FROM item_category_map
                      WHERE item_key = 'name:chicken breast'`))
      .toEqual([{ category: 'Deli' }]);
    expect(rows(db, "SELECT 1 FROM item_category_map WHERE item_key LIKE 'product:%'"))
      .toHaveLength(0);
    // Three unchecked/checked candidates for one key: one row survives, unchecked.
    expect(rows(db, `SELECT is_checked FROM shopping_items
                      WHERE plan_id = 'w1' AND item_key = 'name:chicken breast'`))
      .toEqual([{ is_checked: 0 }]);
    expect(rows(db, "SELECT 1 FROM shopping_items WHERE item_key LIKE 'product:%'"))
      .toHaveLength(0);
  });

  it('rewriteProductKeys re-keys product rows restored into an already-v8 database', async () => {
    // A 2.0/2.1 backup restored after the upgrade: the migration has already
    // run, so the restore must rewrite what it brought back.
    const db = new DatabaseSync(':memory:');
    seedV7(db);
    seedV7Keys(db);
    // Stand in for "already at v8": run the full migration on clean keys first.
    const snapshot = {
      map: rows(db, 'SELECT * FROM item_category_map'),
      items: rows(db, "SELECT * FROM shopping_items WHERE plan_id = 'w1'"),
    };
    db.exec("DELETE FROM item_category_map; DELETE FROM shopping_items WHERE plan_id = 'w1';");
    await runMigrations(adapter(db) as never);
    expect(version(db)).toBe(8);
    for (const r of snapshot.map) {
      db.prepare('INSERT INTO item_category_map (item_key, category, updated_at) VALUES (?, ?, ?)')
        .run(r.item_key, r.category, r.updated_at);
    }
    for (const r of snapshot.items) {
      db.prepare(`INSERT INTO shopping_items
        (id, plan_id, category, category_order, item_order, name, qty, estimated_price,
         is_checked, item_key, planned_qty)
        VALUES (?, ?, ?, 0, 0, ?, ?, 0, ?, ?, ?)`)
        .run(r.id, r.plan_id, r.category, r.name, r.qty, r.is_checked, r.item_key, r.planned_qty);
    }

    await rewriteProductKeys(adapter(db) as never);

    expect(rows(db, 'SELECT item_key, category FROM item_category_map ORDER BY item_key'))
      .toEqual([
        { item_key: 'name:chicken breast', category: 'Frozen' },
        { item_key: 'name:onion', category: 'Fresh Produce' },
      ]);
    expect(rows(db, `SELECT id, item_key FROM shopping_items WHERE plan_id = 'w1' ORDER BY id`))
      .toEqual([
        { id: 's2', item_key: 'name:chicken breast' },
        { id: 's3', item_key: 'name:rice' },
        { id: 's4', item_key: 'name:tuna' },
        { id: 's5', item_key: 'name:onion' },
      ]);
  });

  it('rewriteProductKeys changes nothing when there are no product keys', async () => {
    const db = new DatabaseSync(':memory:');
    seedV7(db);
    seedV7Keys(db);
    await runMigrations(adapter(db) as never);
    const before = {
      map: rows(db, 'SELECT * FROM item_category_map ORDER BY item_key'),
      items: rows(db, 'SELECT * FROM shopping_items ORDER BY id'),
    };
    await rewriteProductKeys(adapter(db) as never);
    expect(rows(db, 'SELECT * FROM item_category_map ORDER BY item_key')).toEqual(before.map);
    expect(rows(db, 'SELECT * FROM shopping_items ORDER BY id')).toEqual(before.items);
  });

  it('reports the version it started from', async () => {
    const upgraded = new DatabaseSync(':memory:');
    seedV7(upgraded);
    await expect(runMigrations(adapter(upgraded) as never)).resolves.toEqual({ fromVersion: 7 });
    await expect(runMigrations(adapter(upgraded) as never)).resolves.toEqual({ fromVersion: 8 });

    const fresh = new DatabaseSync(':memory:');
    await expect(runMigrations(adapter(fresh) as never)).resolves.toEqual({ fromVersion: 0 });
  });

  it('a fresh install reaches v8 with the new columns', async () => {
    const db = new DatabaseSync(':memory:');
    await runMigrations(adapter(db) as never);
    expect(columns(db, 'recipes')).toEqual(expect.arrayContaining(V8_RECIPE_COLUMNS));
    expect(version(db)).toBe(8);
  });

  it('upgrades a v6 install without throwing', async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await expect(runMigrations(adapter(db) as never)).resolves.toBeDefined();
    expect(version(db)).toBe(8);
  });

  it('adds the new columns to an existing shopping_items', async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await runMigrations(adapter(db) as never);
    expect(columns(db, 'shopping_items')).toEqual(
      expect.arrayContaining(['item_key', 'planned_qty']));
  });

  it("marks pre-existing plans as imported", async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await runMigrations(adapter(db) as never);
    const row = db.prepare('SELECT source FROM weekly_plans WHERE id = ?').get('p1') as any;
    expect(row.source).toBe('imported');
  });

  it('preserves existing shopping rows through the upgrade', async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await runMigrations(adapter(db) as never);
    const row = db.prepare('SELECT name, item_key FROM shopping_items WHERE id = ?').get('i1') as any;
    expect(row.name).toBe('Onion');
    expect(row.item_key).toBeNull();   // pre-existing rows are not derived
  });

  it('creates the partial index only after the columns exist', async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await runMigrations(adapter(db) as never);
    const names = db.prepare('PRAGMA index_list(shopping_items)').all().map((r: any) => r.name);
    expect(names).toContain('idx_shopping_item_key');
  });

  it('creates the new tables on an upgrading install', async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await runMigrations(adapter(db) as never);
    expect(columns(db, 'plan_recipes')).toContain('target_serves');
    expect(columns(db, 'item_category_map')).toContain('item_key');
  });

  it('runs clean on a fresh install', async () => {
    const db = new DatabaseSync(':memory:');
    await expect(runMigrations(adapter(db) as never)).resolves.toBeDefined();
    expect(version(db)).toBe(8);
    expect(columns(db, 'shopping_items')).toEqual(
      expect.arrayContaining(['item_key', 'planned_qty']));
  });

  it('is idempotent — a second run changes nothing and does not throw', async () => {
    const db = new DatabaseSync(':memory:');
    seedV6(db);
    await runMigrations(adapter(db) as never);
    await expect(runMigrations(adapter(db) as never)).resolves.toBeDefined();
    expect(version(db)).toBe(8);
  });

  it('lets the partial index hold two null keys but not two equal ones', async () => {
    const db = new DatabaseSync(':memory:');
    await runMigrations(adapter(db) as never);
    // node:sqlite enforces foreign keys by default; the app does not (every
    // REFERENCES in the schema is documentary today). Satisfy the parent row
    // rather than disabling enforcement — a real plan always exists here.
    db.prepare(`INSERT INTO weekly_plans
      (id, week_starting, is_active, meta_json, strategy_json, days_json,
       batch_plan_json, created_at)
      VALUES ('p1','2026-07-20',1,'{}','{}','[]','[]','2026-07-20')`).run();

    const insert = (id: string, key: string | null) =>
      db.prepare(`INSERT INTO shopping_items
        (id, plan_id, category, category_order, item_order, name, qty,
         estimated_price, item_key)
        VALUES (?, 'p1', 'Pantry', 0, 0, 'x', '1', 0, ?)`).run(id, key);

    insert('a', null);
    insert('b', null);            // manual rows: many nulls are fine
    insert('c', 'name:onion');
    expect(() => insert('d', 'name:onion')).toThrow(/UNIQUE/);
  });
});
