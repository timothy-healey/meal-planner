# Recipe library import and a better plan picker

**Date:** 2026-12-16
**Status:** Spec (vetted: `docs/vet-recipe-library-import-2026-12-16.md`)
**Builds on:** [Self-built plans](2026-07-27-self-built-plans-design.md)

## Why

Tim now captures recipes in a Claude chat, from saved Instagram reels and creator
sites. The first run produced a library of 54 recipes. He wants to build his week
in the app from that library: pick recipes, choose how many serves of each, and
get a shopping list.

Two things stop that today:

1. **Recipes only enter the app inside a full `meal_plan.json`.** That import
   also deactivates the current plan and replaces its shopping list
   (`hooks/useImport.ts`). So a library cannot be loaded without throwing away
   the week.
2. **The plan picker doesn't scale to a library.** `RecipePickerSheet` is a flat
   list grouped by meal type with no search, and it closes after every pick. With
   54+ recipes it is slow to use.

A smaller, secondary want is to keep the shop simple by favouring recipes that
share items with what's already planned. Tim's words: "a bit of both [fewer lines
and less waste] but I was more thinking about shared items. It's not a major
need."

## What already exists (not in scope)

- **Build a plan** (self-built plans, July 2026): pick recipes, `Make N serves`
  steppers, a shopping list derived and merged from the recipes' ingredients.
- **New plan at any time** (`1b1e7a2`): the Plan tab's **New plan** button works
  on both plan types. It deactivates the current plan and starts an empty one with
  an empty list, and asks first only when the old list has checked or hand-added
  items (`lib/plan/replaceWarning.ts`). The old plan stays in the database for
  purchase history. Tim asked for this ("start a new plan at any point, that will
  clear the shopping lists and the recipes for the week"). It is already built,
  so this spec doesn't change it.

## Goals

1. **Import recipes on their own.** A separate recipes-only file, with its own
   **Import recipes** button, adds or updates library recipes and never touches a
   plan or shopping list.
2. **A generic name per ingredient (`item_name`, the Catalog's existing term).** Shared items are counted
   by exact matches on this name ("exact matches on a plain shopping name" was
   Tim's call). It also makes the derived shopping list merge the same item across
   recipes, which today it almost never does for untagged ingredients.
3. **Recipe thumbnails**, downloaded at import and replaceable by Tim
   (§9).
4. **Provenance on recipes:** source link, creator and completeness, so a recipe
   Claude estimated or only partly captured is visibly marked as such.
5. **Picker that handles a library:** search (by title and ingredient), pick
   several recipes before closing.
6. **A light "shares N items" hint** in the picker, plus a section ranking
   recipes by how many items they share with the current plan. Lowest priority;
   it can be cut without hurting goals 1–5.

## Non-goals

- Fuzzy or substitution matching (thigh ≈ breast). Exact `item_name` match only.
- Pack sizes, batch-rounding nudges, waste scoring (handover F8).
- Day assignment, prep timeline, freezer tracking (F11–F14).
- Search and filters on the Recipes tab itself. The picker gets search; the tab
  can reuse it later.
- Paste-from-clipboard import. Add it later if picking a file is a hassle.
- Capturing recipes (Instagram extraction). That stays in Claude; the app only
  owns the import contract.

## Anti-goals

- An import that can change the active plan or its shopping list in any way
  other than re-deriving lines from recipes it updated.
- A recipes file that silently loads as a plan, or a plan file that silently
  loads as recipes.
- Wiping data Tim made in the app (favourite, notes) when a library is
  re-imported.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | A separate recipes file format and its own **Import recipes** button on the Recipes tab | A clear contract for Claude; can't accidentally replace the week. One more button. |
| B | One import button that detects whether the file is a plan or recipes | One button, but one path doing two jobs; a plan missing a key could quietly become a recipes-only import. |
| C | A or B, pasting JSON instead of picking a file | Quicker from a phone chat. Deferred; can be added on top of A. |

Tim picked A.

For shared-item matching: exact match on a Claude-assigned `item_name` (chosen) vs
fuzzy matching in the app vs mapping every ingredient to a Catalog product. Name
normalisation alone was measured in the self-built plans spec at 45 names → 45
groups (zero merging), so in-app matching on recipe names doesn't work. Catalog
products would need Tim to tag every ingredient by hand. A `item_name` written at
capture time costs nothing extra in the chat.

## Design

### 1. Recipe library file

A new file format, `recipe_library.json`, with its own JSON Schema at
`regenerate/recipe_library.schema.json`:

```json
{
  "schema_version": "recipes-1.0",
  "kind": "recipe_library",
  "recipes": [ /* Recipe, as in meal_plan.json, plus the optional fields below */ ]
}
```

- `kind: "recipe_library"` is required and is what the recipes importer checks
  first. The plan importer rejects files with this `kind`, and the recipes
  importer rejects files without it. This is the guard against the anti-goal.
- Each recipe uses the existing `Recipe` shape from `meal_plan.types.ts`
  (id, title, meal_type, servings, calories/protein per serve, cook_method,
  prep/cook minutes, ingredients, method_steps), so Claude writes recipes the
  same way in both files.
- New **optional** recipe fields (both file formats):
  - `source_url: string`: link to the reel or creator page.
  - `creator: string`: e.g. `"hermanathome"`.
  - `completeness`: one of `"full" | "creator_site" | "method_filled" |
    "amounts_missing" | "amounts_estimated" | "incomplete"`. These are the six
    statuses from the capture chat.
- **Required fields stay required.** `servings`, calories and protein per
  serve, and prep and cook minutes are `NOT NULL` in `recipes`. When a capture
  doesn't state them, Claude estimates them, as the capture chat already did
  for all 54 recipes. `completeness` and `notes` say that it's an estimate. A
  missing amount is written as a `note` amount (`"amount unknown"`). The
  schema doesn't change, so there's no table rebuild. *(Claude's call.)*
- Optional `notes: string`: Claude's capture notes. On **insert** it fills
  `recipes.notes`. On update it's ignored, because `notes` is Tim's field
  once the recipe exists.
- The 54-recipe library from the December chat is a spreadsheet, not this
  format. Claude re-emits it as `recipe_library.json` using the capture doc
  (§8). That is the first real import and the test fixture.
- New **optional** ingredient field (both file formats):
  - `item_name: string`: the generic name, the same field and vocabulary as Catalog's `products.item_name` ("the loose link back to an ingredient", DOMAIN.md). Lowercase, singular, no prep, no
    brand, no quantity: `"chicken breast"`, `"spring onion"`, `"greek yoghurt"`.

`meal_plan.schema.json` gains the same optional fields; `schema_version` for
plans goes to 1.4. Old files remain valid.

### 2. Storage — migration v8

```sql
ALTER TABLE recipes ADD COLUMN source_url   TEXT;
ALTER TABLE recipes ADD COLUMN creator      TEXT;
ALTER TABLE recipes ADD COLUMN completeness TEXT;
ALTER TABLE recipes ADD COLUMN image_file   TEXT;
ALTER TABLE recipes ADD COLUMN image_source TEXT;
ALTER TABLE recipes ADD COLUMN image_url    TEXT;
```

All nullable, no default needed. `NULL` completeness means "not recorded"
(everything imported before this change), shown the same as `full`.

`item_name` lives inside `ingredients_json`, next to the existing optional
`product_id`. No column.

`RecipeRow` and the `Ingredient` type gain the matching optional fields.
`RecipeCompleteness` is a named union.

**Backup:** append `source_url`, `creator`, `completeness`, `image_file`,
`image_source`, `image_url` to the `recipes`
column list in both export and `executeRestore`; bump `backup_version` to `2.2`.
`insertRows` already omits absent columns, so 2.0/2.1 backups restore unchanged.

### 3. Import path

`useImportRecipes` (new hook), wired to an **Import recipes** button on the
Recipes tab: in the header, and in the empty state beside the existing hint.

Steps: pick file → copy to cache → parse (same as `useImport`) → validate →
upsert in one transaction → re-derive the active plan if needed → report.

**Shared recipe coercion.** Extract the recipe → `RecipeRow` mapping out of
`transformPlan` into one function (`lib/import/recipe.ts`) used by both
importers, so `item_name`, `product_id` and provenance survive either path. Today
`coerceIngredient` drops unknown ingredient fields; it must now keep `item_name`.

**Validation** (`validateRecipeLibrary`): object with `kind ===
"recipe_library"` and a non-empty `recipes` array; each recipe has the required
`Recipe` fields with the right types; `meal_type` is one of the four;
`completeness`, if present, is one of the six. **Any failure rejects the whole
file** and names the offending recipe id and field, consistent with plan import.
Duplicate ids within the file are an error.

**Upsert by `id`:**

- New id → insert, `source = 'imported'`.
- Existing id → update the fields Claude owns: title, meal_type, servings,
  macros, cook_method, times, ingredients_json, method_steps_json, source_url,
  creator, completeness.
- **Never overwritten:** `is_favourite`, `notes`, `created_at`. (Same rule plan
  import already follows for favourites.)
- **A missing optional field keeps the stored value, on both importers.**
  `source_url`, `creator` and `completeness` update as
  `COALESCE(excluded.x, recipes.x)`. For `item_name`, which lives inside the
  replaced `ingredients_json`, an incoming ingredient without `item_name` takes it
  from the stored ingredient with the same `item` text (exact, trimmed). This
  matters because a weekly `meal_plan.json` that reuses a library id would
  otherwise wipe the backfilled generic names. Plan import uses the same
  update rule through the shared coercion. *(Claude's call.)*
- In-app ingredient edits *are* overwritten by a re-import of the same id. That
  is how plan import behaves today; re-importing means "Claude's version wins".
  *(Claude's call: flag it in the success message rather than build merge logic.)*

**Re-derivation.** If the active plan is self-built and any updated recipe is in
it, call `reDeriveActivePlan` after commit. This is the existing trigger for an
ingredient edit (self-built spec, trigger site 2), reached by a new route.
`item_name` changes the item keys (below). Today `applyDerivation` **deletes** a
checked row whose key has left the list (added for the Catalog-merge case), so
re-importing mid-shop would make a ticked item vanish and come back unticked
under its new name. **Accepted (Tim's call):** mid-shop re-imports are rare. No tick carry-over;
a test pins the behaviour so it stays deliberate.

**Result message:** `"Added 41 recipes, updated 13."` If any updated recipe had
in-app ingredient edits we can't detect cheaply, don't try; the message is just
the counts.

**Recipe ids.** Claude must produce stable snake_case ids (as plan recipes
already do: `beef_stew`). A library recipe with the same id as an older
plan-imported recipe *updates* it. That is intended: it's how the shopping-name
backfill works (export → Claude adds `item_name` → re-import). The capture
instructions must tell Claude to reuse ids for the same dish and make new ones
for new dishes.

### 4. One merge key: the generic name

**Tim's call: merge everything by generic name**, product-tagged ingredients
included. Today a tagged ingredient keys as `product:<id>`, so two chicken-breast
products, or one tagged and one untagged, give separate lines. That defeats the
point of a generic name.

`ItemKey.fromIngredient` (Catalog-owned, `lib/catalog/itemKey.ts`) resolves a
**generic name**, then keys on it:

```
product_id  → products.item_name of that product
item_name   → the ingredient's own item_name
otherwise   → the ingredient's raw item text
key = 'name:<normalise(generic name)>'
```

`fromIngredient` now needs the product's `item_name`, so it takes a lookup
(`productId → item_name`) rather than reading the ingredient alone; `derive.ts`
already receives data, so the lookup is passed in. A `product_id` with no
matching product (deleted) falls through to the next rule. `product:` keys are
no longer produced.

**Migration (v8, same step as the recipe columns):**
- Rewrite `item_category_map` keys `product:<id>` → `name:<normalise(item_name)>`.
  When two rows collide, keep the most recent `updated_at`. Learned categories
  carry over.
- Rewrite `shopping_items.item_key` the same way for derived rows, collapsing
  any that now collide within a plan (sum is not attempted; the next
  re-derivation rebuilds qty for unchecked rows, and a checked duplicate is
  dropped in favour of the unchecked one). Then re-derive the active plan once.

**Catalog triggers still apply, with a new shape:** renaming a product's
`item_name` changes the key (already trigger site 7); merging products only
changes keys when their `item_name`s differ; deleting a product drops to the
ingredient's own `item_name` or raw text. Same seven trigger sites, no new ones.

A `name:` key also means an ingredient's generic name **borrows the category**
of a hand-added row with the same normalised name (via history). It does **not**
merge with that row: hand-added rows (`item_key IS NULL`) stay untouched, as
today.

**Display name** for a line: the generic name if one came from a product or an
ingredient's `item_name` (capitalised first letter; product wins over
ingredient), else today's shortest-raw-name rule.

`ItemKey.isProduct` / `productId` become unused; remove them.

### 5. Provenance on the recipe screen

`app/recipe/[id].tsx`:

- **Open original** link (opens `source_url` in the browser), under the title
  when present, with the creator name if known: `@hermanathome · Open original`.
- A small status note when completeness is not `full`/`creator_site`/null:
  "Method written by Claude", "Amounts missing", "Amounts estimated from video",
  "Incomplete recipe". Wording is the builder's; it must be plain and not alarming.

`RecipeCard` shows the same short status, so estimated recipes are visible in
lists and the picker.

### 6. Picker

`RecipePickerSheet` changes. It stays one sheet, opened by `+ Add a recipe`.

```
Add recipes                          ✕
[🔍 Search recipes or ingredients    ]

Shares items with your plan            ← only when the plan has ≥1 recipe
  ○ Egg bake bites     Shares 3 · spinach, cottage cheese, egg
  ○ Chicken burrito    Shares 2 · chicken breast, rice

Dinner
  ● Beef wraps         Serves 6
  ○ Honey teriyaki     Serves 4 · Amounts estimated
  ✓ Marry me chicken   In plan
…
              [ Add 2 recipes ]
```

- **Search:** `fuse.js` (already a dependency) over title and each ingredient's
  `item` and `item_name`. Results replace the grouped list while typing, flat,
  best match first.
- **Multi-select:** tapping a row toggles it. Recipes already in the plan show
  "In plan" and can't be toggled. The footer button reads `Add N recipes` and is
  disabled at 0. Closing without tapping it adds nothing.
- **Serves:** each picked recipe is added at its own `servings`, as today. Tim
  sets `Make N serves` on the plan list afterwards. No serves control in the
  picker. *(Claude's call: one stepper in one place.)*
- **Adding several:** insert all `plan_recipes` rows, then re-derive **once**
  (not once per recipe). `usePlanRecipes` gains `addRecipes(ids)`.

### 7. Shared-item hint (lowest priority)

Pure function in `lib/plan/overlap.ts`:

```
sharedItems(candidate, planRecipes) → { count, names[] }
```

- The plan's item set is the union of `ItemKey.fromIngredient` over every
  ingredient of the recipes currently in the plan.
- A candidate's shared items are its distinct keys found in that set.
- **Ignore pantry staples** (`PANTRY_STAPLE_KEYS`, the domain's term, see
  `PantryStaple`): water, salt, pepper, black pepper,
  oil, olive oil, cooking spray. These are matched on the normalised key.
  Otherwise every recipe "shares" three items. This isn't "ignore note-only
  amounts", because missing amounts are also written as notes (§1), and
  `amounts_missing` recipes would then never share anything. *(Claude's call.)*
- The "Shares items with your plan" section lists the top 5 candidates with
  count ≥ 2, highest first, ties by title. Every row in the main list also shows
  `Shares N` when N ≥ 1.
- Selected-but-not-yet-added recipes don't count toward the plan's set. The hint
  reflects the plan as it stands. *(Claude's call: keeps the list from
  reshuffling under your finger.)*

### 8. Telling Claude the contract

- `regenerate/recipe_library.schema.json`: the schema above.
- `regenerate/HOW_TO_CAPTURE_RECIPES.md`: how to produce the file. It covers
  stable ids, the six completeness values, °C and metric, and `item_name` rules:
  lowercase, singular, generic, and **reuse an existing `item_name` whenever one
  fits.**
- **Ingredient names carry no prep** (Tim's call, raised in the vet). `item` is
  the ingredient as you'd recognise it, with its amount: `"Spring onion"`, 3.
  Prep (*sliced*, *cubed*) and allocation (*reserve ~400g for wraps*) go in the
  method, gathered into a first step that starts `Prep:`. This applies to the
  capture guide and `HOW_TO_REGENERATE.md` alike. Existing recipes keep their
  names until re-exported and re-imported. DOMAIN.md records the changed rule.
- **Existing generic names.** `buildClaudeContext` (`lib/exportContext.ts`) adds a
  `item_names` array: every distinct `item_name` in the library, plus
  Catalog product `item_name`s, deduplicated with **Catalog's comparison rule**
  (`normaliseItemName`), not a looser or stricter one. Generic names stay plain
  text with no table of their own until renaming one everywhere is a real need
  (vet F2, Tim confirmed). That is the vocabulary Claude reuses, which is
  what makes exact matching work across separate chats.
- **Library export for backfill.** The same export also gains `recipes`: the
  full library in recipe-library shape. Tim can then hand it to Claude to add
  `item_name` to old recipes and re-import. *(Claude's call: reuse the existing
  export button rather than add another.)*

### 9. Thumbnails

**Tim's call:** download images at import; Tim can replace one himself.

Instagram cover URLs expire within days, so the app never stores a remote URL
for display. It keeps its own copy.

- **File:** optional recipe field `image_url: string` (both formats). It's only
  read during import.
- **Storage:** migration v8 adds `recipes.image_file TEXT` (a filename, not a
  path, because the app's documents path can change between installs) and
  `recipes.image_source TEXT` (`'imported' | 'user'`, named union
  `RecipeImageSource`). Files live in `Paths.document/recipe-images/`, named
  `<recipeId>-<timestamp>.jpg` so a replacement never collides with a cached
  copy of the old one.
- **Size:** resize to 800px on the long edge, JPEG ~0.7, using
  `expo-image-manipulator` (new dependency). About 100 KB each, so 54 recipes is
  about 5 MB.
- **Import:** after the database transaction commits, download images one or
  two at a time, with no blocking UI beyond the import status: `"Added 41
  recipes, updated 13. Fetching pictures…"`, then the final counts including
  `"3 pictures couldn't be downloaded"`. A failed download leaves the recipe
  without an image and never fails the import. Downloading outside the
  transaction keeps a slow network from holding the database open.
- **Re-import:** a recipe with `image_source = 'user'` keeps its picture,
  following the same "Tim's data wins" rule as favourites and notes. An
  `'imported'` picture is replaced only when the incoming `image_url` differs
  from the one last used. Store `recipes.image_url` (the last URL used) for
  that comparison. A missing `image_url` keeps the current picture.
- **Tim's own picture:** on the recipe screen, tap the picture (or the
  placeholder) → **Choose photo**, **Take photo**, **Remove photo**.
  `expo-image-picker` (new dependency) with a square crop. The result goes
  through the same resize, sets `image_source = 'user'` and deletes the old
  file. Remove clears both columns and the file.
- **Where it shows:** recipe screen header (large), `RecipeCard` on the
  Recipes tab, picker rows, and the plan's recipe list (`PlanRecipeList`)
  (small square). A recipe with no picture gets a plain placeholder in the
  app's tokens, not a stock image.
- **Backup:** image files are **not** in the backup JSON. The columns are, so
  a restore on the same phone keeps pictures. On a new phone the picture is
  missing; a re-import fills `'imported'` pictures back in, and `'user'`
  pictures are lost. Rendering must treat a filename whose file is missing as
  "no picture", not as an error. *(Claude's call: Tim agreed to the trade-off
  when choosing download-at-import.)*
- **Deleting a recipe** deletes its image file.
- `image_slug` in `meal_plan.schema.json` is unrelated (asset-folder slug,
  unused) and is left alone.

### 10. Setting a generic name in the app

*(Vet F3, Tim confirmed.)* `IngredientSheet` gets a **Generic name** field.

- It's filled from the linked product's `item_name` when the ingredient is tagged,
  otherwise from the ingredient's own `item_name`. It's empty for new ingredients.
- Saving keeps `item_name` on the ingredient. Today the sheet saves only
  `{ item, amount }` (`components/IngredientSheet.tsx:268`), so editing an
  imported ingredient would **wipe** its generic name. That must not happen.
- When the sheet creates a product, the product's `item_name` is the generic
  name if one is set, else today's lowercased ingredient name (`:259`).
- Saving goes through the existing `useRecipeIngredients` update, which already
  re-derives the active plan. There are no new trigger sites.

## Edge cases

- File is a plan (`kind` missing): "This is a meal plan file. Use Import plan on
  the Plan tab."
- Plan importer given a library file: the mirror message.
- Recipe in the file with zero ingredients: allowed (incomplete captures).
- `servings` ≤ 0: rejected by validation (the derivation already guards against
  divide-by-zero, but there's no reason to store it).
- Empty `item_name` string: treated as absent.
- Two ingredients in one recipe with the same `item_name` (e.g. onion for sauce and
  for garnish): they merge into one line, as they should; for the hint they count
  once.
- A recipe deleted then re-imported: insert as new; dangling `plan_recipes` from
  before resolve again because ids match.

## Testing

- Pure: `validateRecipeLibrary` (good file, each failure kind, plan file
  rejected), shared recipe coercion (keeps `item_name`, `product_id`, provenance),
  `ItemKey.fromIngredient` precedence, display-name rule, `sharedItems`
  (staples ignored, duplicates once), and a missing `item_name` filled from the stored ingredient on both importers.
- Hook: upsert preserves `is_favourite`/`notes`; updates Claude-owned fields;
  doesn't touch `weekly_plans` or `shopping_items` except via re-derive;
  re-derives when an updated recipe is in the active self-built plan, and not
  otherwise.
- Plan import keeps `item_name` and provenance.
- Generic-name key: two products with the same `item_name`, and a tagged plus an
  untagged ingredient, each give one line; deleted product falls through.
- Migration rewrites `product:` keys in `item_category_map` and `shopping_items`,
  resolving collisions as specified.
- Thumbnails: failed download doesn't fail import; re-import keeps a `'user'`
  picture and refreshes an `'imported'` one only on a changed URL; missing file
  renders as placeholder.
- Migration v7 → v8; backup 2.1 → restore → 2.2 round-trip.
- Picker: multi-add re-derives once.
- Re-import that changes a checked line's key: the old checked row is removed
  and the new line appears unchecked (accepted behaviour).

## Suggested build order

1. Migration, types, backup, shared coercion, plan import keeps new fields.
2. Recipes file, validator, `useImportRecipes`, button.
3. `ItemKey` + display name.
4. Picker search + multi-select.
5. Provenance on recipe screen and card.
6. Thumbnails: download at import, then picking your own.
7. Claude-facing schema, capture doc, export additions.
8. Shared-item hint.
9. Generic name on the ingredient sheet.

## Left to the builder

- Exact copy for buttons, status notes and errors (plain, short).
- Picker layout details within the sketch; Fuse thresholds.
- Where exactly the Import recipes button sits in the Recipes tab header.
