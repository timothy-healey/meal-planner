export const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS recipes (
    id                  TEXT PRIMARY KEY,
    title               TEXT NOT NULL,
    meal_type           TEXT NOT NULL,
    servings            INTEGER NOT NULL,
    calories_per_serve  INTEGER NOT NULL,
    protein_per_serve_g INTEGER NOT NULL,
    cook_method         TEXT NOT NULL,
    prep_minutes        INTEGER NOT NULL,
    cook_minutes        INTEGER NOT NULL,
    ingredients_json    TEXT NOT NULL,
    method_steps_json   TEXT NOT NULL,
    is_favourite        INTEGER DEFAULT 0,
    source              TEXT DEFAULT 'imported',
    notes               TEXT,
    created_at          TEXT NOT NULL,
    source_url          TEXT,
    creator             TEXT,
    completeness        TEXT,
    image_file          TEXT,
    image_source        TEXT,
    image_url           TEXT
  );

  CREATE TABLE IF NOT EXISTS weekly_plans (
    id               TEXT PRIMARY KEY,
    week_starting    TEXT NOT NULL,
    is_active        INTEGER DEFAULT 0,
    meta_json        TEXT NOT NULL,
    strategy_json    TEXT NOT NULL,
    days_json        TEXT NOT NULL,
    batch_plan_json  TEXT NOT NULL,
    created_at       TEXT NOT NULL,
    source           TEXT NOT NULL DEFAULT 'imported'
  );

  CREATE TABLE IF NOT EXISTS shopping_items (
    id               TEXT PRIMARY KEY,
    plan_id          TEXT NOT NULL REFERENCES weekly_plans(id),
    category         TEXT NOT NULL,
    category_order   INTEGER NOT NULL,
    item_order       INTEGER NOT NULL,
    name             TEXT NOT NULL,
    qty              TEXT NOT NULL,
    estimated_price  REAL NOT NULL,
    is_oneoff        INTEGER DEFAULT 0,
    note             TEXT,
    is_checked       INTEGER DEFAULT 0,
    -- NULL means the row was added by hand and the projection must not touch it.
    item_key         TEXT,
    -- What the plan's recipes currently call for. Copied into qty only while
    -- the row is unchecked, so a difference marks a line that has drifted.
    planned_qty      TEXT
  );

  CREATE TABLE IF NOT EXISTS products (
    id                TEXT PRIMARY KEY,
    brand             TEXT NOT NULL,
    product_name      TEXT NOT NULL,
    item_name         TEXT NOT NULL,
    basis             TEXT NOT NULL DEFAULT 'per_100g'
                        CHECK (basis IN ('per_100g', 'per_100mL', 'per_unit')),
    cal_per_basis     REAL,
    protein_per_basis REAL,
    carbs_per_basis   REAL,
    fat_per_basis     REAL,
    updated_at        TEXT NOT NULL,
    UNIQUE (brand, product_name)
  );

  CREATE INDEX IF NOT EXISTS idx_products_item_name
    ON products(item_name);

  CREATE TABLE IF NOT EXISTS purchase_history (
    id              TEXT PRIMARY KEY,
    plan_id         TEXT REFERENCES weekly_plans(id),
    item_name       TEXT NOT NULL,
    store_id        TEXT REFERENCES stores(id),
    product_id      TEXT REFERENCES products(id),
    qty_amount      REAL,
    qty_unit        TEXT CHECK (qty_unit IN ('g', 'kg', 'mL', 'L', 'units')),
    price           REAL,
    is_sale         INTEGER NOT NULL DEFAULT 0,
    barcode         TEXT,
    purchased_at    TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'confirmed'
  );

  CREATE INDEX IF NOT EXISTS idx_purchase_history_item_name
    ON purchase_history(item_name);

  CREATE INDEX IF NOT EXISTS idx_purchase_history_barcode
    ON purchase_history(barcode);

  CREATE TABLE IF NOT EXISTS barcode_stores (
    barcode     TEXT NOT NULL,
    store       TEXT NOT NULL,
    first_seen  TEXT NOT NULL,
    PRIMARY KEY (barcode, store)
  );

  CREATE TABLE IF NOT EXISTS barcode_nutrition (
    barcode          TEXT PRIMARY KEY,
    brand_name       TEXT,
    item_name        TEXT NOT NULL,
    cal_per_100g     REAL NOT NULL,
    protein_per_100g REAL NOT NULL,
    carbs_per_100g   REAL NOT NULL,
    fat_per_100g     REAL NOT NULL,
    scanned_at       TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stores (
    id          TEXT PRIMARY KEY,
    chain       TEXT NOT NULL,
    branch      TEXT NOT NULL,
    created_at  TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS store_aisles (
    id          TEXT PRIMARY KEY,
    store_id    TEXT NOT NULL REFERENCES stores(id),
    aisle_label TEXT NOT NULL,
    sort_order  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS item_aisle_map (
    id          TEXT PRIMARY KEY,
    store_id    TEXT NOT NULL REFERENCES stores(id),
    barcode     TEXT,
    item_name   TEXT NOT NULL,
    aisle_id    TEXT NOT NULL REFERENCES store_aisles(id),
    updated_at  TEXT NOT NULL
  );

  -- Which recipes a self-built plan is cooking, and how many serves of each.
  CREATE TABLE IF NOT EXISTS plan_recipes (
    id            TEXT PRIMARY KEY,
    plan_id       TEXT NOT NULL REFERENCES weekly_plans(id),
    recipe_id     TEXT NOT NULL REFERENCES recipes(id),
    target_serves INTEGER NOT NULL,
    sort_order    INTEGER NOT NULL,
    UNIQUE (plan_id, recipe_id)
  );

  -- Learned item-to-category placements, keyed by ItemKey.
  CREATE TABLE IF NOT EXISTS item_category_map (
    item_key   TEXT PRIMARY KEY,
    category   TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

// NOTE: idx_shopping_item_key is created in the v7 migration block, not here.
// SCHEMA_SQL runs first on every launch, and `CREATE TABLE IF NOT EXISTS`
// no-ops against an existing table — so on an upgrading install the new
// columns don't exist yet and an index referencing item_key throws
// "no such column", before the ALTERs that would have added it.
