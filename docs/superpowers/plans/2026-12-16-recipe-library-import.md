# Recipe Library Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load recipes on their own from a `recipe_library.json`, merge shopping lines by generic name, find and multi-pick recipes in the plan picker, show where a recipe came from, keep a thumbnail per recipe, and hint which recipes share items with the plan.

**Architecture:** One shared recipe coercion and one shared upsert serve both importers. `ItemKey` resolves a *generic name* (product `item_name`, else ingredient `item_name`, else raw text) and keys on it, so `product:` keys disappear; migration v8 rewrites stored keys. Images are downloaded after the import transaction commits and stored as app-owned files; the database holds only a filename.

**Tech Stack:** TypeScript · React Native 0.85 / Expo SDK 56 · expo-router · expo-sqlite · expo-file-system (`File`, `Paths`, `Directory`) · fuse.js · new: expo-image-picker, expo-image-manipulator · Jest + @testing-library/react-native, `node:sqlite` for migration integration tests.

**Spec:** `docs/superpowers/specs/2026-12-16-recipe-library-import-design.md` (vetted: `docs/vet-recipe-library-import-2026-12-16.md`)

## Global Constraints

- **Read the Expo v56 docs before writing code that uses an Expo API** (AGENTS.md): https://docs.expo.dev/versions/v56.0.0/. In particular, check `expo-file-system` (`File`, `Directory`, `Paths`, `File.downloadFileAsync`), `expo-image-picker` and `expo-image-manipulator` there, not from memory.
- Install new Expo packages with `npx expo install expo-image-picker expo-image-manipulator` (never plain npm, so the versions match SDK 56).
- Forward-only migrations keyed on `PRAGMA user_version`; this feature is **v8**, one block. New columns also go into `SCHEMA_SQL` for fresh installs, with the ALTERs wrapped in `try {} catch {}` as v7 does.
- Every new column is nullable or has a DEFAULT. `backup_version` goes to `'2.2'`; 2.0 and 2.1 backups must still restore.
- Named unions, not bare strings: `RecipeCompleteness = 'full' | 'creator_site' | 'method_filled' | 'amounts_missing' | 'amounts_estimated' | 'incomplete'`; `RecipeImageSource = 'imported' | 'user'`.
- `item_name` is the field name on ingredients, the same term as `products.item_name`. Never `shop_as`.
- Recipe upserts **never** overwrite `is_favourite`, `notes`, `created_at`, `image_file`, `image_source`, `image_url`.
- Optional provenance fields missing from an incoming recipe keep the stored value (`COALESCE(excluded.x, recipes.x)`), on both importers.
- Copy is plain and short. Exact strings fixed by this plan are in the tasks that use them.
- Run the full suite with `npm test`; type-check with `npx tsc --noEmit`. Both pass at the end of every task.

## Review Focus

1. **A picker selection survives typing and clearing a search.** Pick two, search, pick a third, clear: all three are still selected and `Add 3 recipes` adds all three. Test in Task 6.
2. **An image URL that answers with a login page or 403 is a failure, not a picture.** A non-2xx response or a non-`image/*` content type leaves no file behind and counts as "couldn't be downloaded". Test in Task 8.
3. **A download cut off part-way leaves no half-written file.** Download to a temp file in `Paths.cache`, then move into `recipe-images/` only after resize succeeds. Test in Task 8.
4. **A product with a blank `item_name` doesn't collapse everything into one line.** Whitespace-only generic names count as absent and fall through to the next rule. Test in Task 2.
5. **A search with no matches says so.** Shows `No recipes match "<query>"` rather than an empty sheet. Test in Task 6.

---

### Task 1: Recipe fields, migration v8 columns, backup 2.2

**Files:**
- Modify: `types/db.ts` (RecipeRow, new unions)
- Modify: `meal_plan.types.ts` (Ingredient, Recipe, new `LibraryRecipe`, `RecipeLibrary`)
- Modify: `lib/db/schema.ts` (recipes CREATE TABLE)
- Modify: `lib/db/migrations.ts` (v8 block)
- Modify: `hooks/useRecipes.ts` (`Recipe` + `parseRecipe`)
- Modify: `hooks/useBackup.ts` (recipes column list, `backup_version`)
- Test: `__tests__/lib/db/migrations.integration.test.ts`, `__tests__/hooks/useBackup.test.ts`, `__tests__/hooks/useRecipes.test.ts`

**Interfaces:**
- Produces:
  - `types/db.ts`: `export type RecipeCompleteness = …` (six values above); `export type RecipeImageSource = 'imported' | 'user'`; `RecipeRow` gains `source_url: string | null; creator: string | null; completeness: RecipeCompleteness | null; image_file: string | null; image_source: RecipeImageSource | null; image_url: string | null`.
  - `meal_plan.types.ts`: `Ingredient` gains `item_name?: string`. `Recipe` gains optional `source_url?: string; creator?: string; completeness?: RecipeCompleteness; image_url?: string; notes?: string`. `export type LibraryRecipe = Omit<Recipe, 'image_slug'> & { image_slug?: string }`. `export interface RecipeLibrary { schema_version: string; kind: 'recipe_library'; recipes: LibraryRecipe[] }`.
  - `hooks/useRecipes.ts` `Recipe` gains `source_url`, `creator`, `completeness`, `image_file`, `image_source` (same types as the row).

- [ ] **Step 1: Write the failing migration test** in `migrations.integration.test.ts`: `it('v8 adds provenance and image columns to recipes')`. Seed a v7 database (extend the existing seed helper), run `runMigrations`, assert `columns(db, 'recipes')` contains `source_url`, `creator`, `completeness`, `image_file`, `image_source`, `image_url`, an existing recipe row reads `null` for each, and `version(db) === 8`. Add `it('a fresh install reaches v8 with the new columns')`.
- [ ] **Step 2: Run it.** `npm test -- migrations.integration` → FAIL (columns missing, version 7).
- [ ] **Step 3: Implement.** Add the six columns to `SCHEMA_SQL`'s recipes table; add `if (version < 8) { … ALTER TABLE recipes ADD COLUMN … (each in try/catch) …; PRAGMA user_version = 8 }`. Task 2 adds the key rewrite to this same block, before the version pragma. Update the types above; `parseRecipe` passes the new columns through.
- [ ] **Step 4: Run it.** Expect PASS.
- [ ] **Step 5: Backup test.** In `useBackup.test.ts`: `it('exports backup_version 2.2')`; `it('restores the new recipe columns')` (a recipe with `image_file: 'x.jpg'`, `completeness: 'amounts_estimated'` is inserted with those values); `it('restores a 2.1 backup whose recipes lack the new columns')` (the INSERT names only the columns present). Run → FAIL.
- [ ] **Step 6: Implement.** Append `'source_url','creator','completeness','image_file','image_source','image_url'` to the recipes column list in `executeRestore`; set `backup_version: '2.2'`. Run → PASS. `npx tsc --noEmit` → clean.
- [ ] **Step 7: Commit.** `feat(db): migration v8 — recipe provenance and image columns, backup 2.2`

---

### Task 2: Generic-name item key

**Files:**
- Modify: `lib/catalog/itemKey.ts`
- Modify: `lib/plan/derive.ts`
- Modify: `lib/plan/reDeriveActivePlan.ts`
- Modify: `lib/db/migrations.ts` (v8 block: key rewrite; return `{ fromVersion }`)
- Modify: `providers/DatabaseProvider.tsx` (re-derive once after an upgrade past v8)
- Test: `__tests__/lib/catalog/itemKey.test.ts`, `__tests__/lib/plan/derive.test.ts`, `__tests__/lib/db/migrations.integration.test.ts`, `__tests__/lib/plan/applyDerivation.test.ts` (fixtures only), `__tests__/providers/DatabaseProvider.test.tsx`

**Interfaces:**
- Produces (`lib/catalog/itemKey.ts`):
  - `export type ProductItemName = (productId: string) => string | null`
  - `ItemKey.genericName(ing: Ingredient, productItemName: ProductItemName): string | null`: the product's `item_name` if `ing.product_id` resolves to a non-blank name, else `ing.item_name` if non-blank, else `null`. Trimmed.
  - `ItemKey.fromIngredient(ing: Ingredient, productItemName: ProductItemName): ItemKey` = `fromName(genericName ?? ing.item)`.
  - `ItemKey.fromName`, `ItemKey.parse` unchanged. **Remove** `isProduct` and `productId`.
- Produces (`lib/db/migrations.ts`): `runMigrations(db): Promise<{ fromVersion: number }>` (the `user_version` read at the start). Existing callers that ignore the result are unaffected.
- Produces (`lib/plan/derive.ts`): `DeriveLookups` replaces `displayNameFor` with `productItemName: ProductItemName`. `categoryFor` unchanged.

- [ ] **Step 1: Failing key tests** in `itemKey.test.ts` (replace the product-key tests):
  - `genericName` prefers the product: `{item:'Chicken thigh fillets, cubed', item_name:'chicken thigh', product_id:'p1'}` with `p1 → 'Chicken breast'` → `'Chicken breast'`.
  - falls back to `item_name` when the product is unknown (`() => null`) → `'chicken thigh'`.
  - a blank product name (`p1 → '   '`) falls through to `item_name`; a blank `item_name` falls through to `null`. *(Review Focus 4)*
  - `fromIngredient` for a tagged and an untagged chicken-breast ingredient are equal: `'name:chicken breast'`.
  - two different products both named `'Greek yoghurt'` give equal keys.
- [ ] **Step 2: Run.** `npm test -- itemKey` → FAIL.
- [ ] **Step 3: Implement** `itemKey.ts` as above.
- [ ] **Step 4: Failing derive tests** in `derive.test.ts`:
  - a recipe with `{item:'Boneless chicken thigh, cubed', item_name:'chicken thigh'}` and another with `{item:'Chicken thigh fillets', item_name:'chicken thigh'}` → **one** line, `name === 'Chicken thigh'` (first letter capitalised, rest as written).
  - display name: a product-backed generic name beats an ingredient `item_name` in the same bucket; with no generic name anywhere, the shortest-raw-name rule still applies (keep the existing tests).
  - when several ingredients in a bucket have generic names, the first by (recipe `sortOrder`, ingredient index) supplies the display name.
- [ ] **Step 5: Run.** FAIL.
- [ ] **Step 6: Implement.** `buildLines` computes the key with `ItemKey.fromIngredient(ing, lookups.productItemName)` and records each candidate's `genericName`. The display name is the first generic name by (sortOrder, index), capitalised, else `shortestName`. `categoryFor` still receives the shortest raw name (unchanged comment holds). In `reDeriveActivePlan`, pass `productItemName: (id) => nameById.get(id) ?? null`. Update `applyDerivation.test.ts` fixtures that use `ItemKey.parse('product:B')` to name keys (behaviour unchanged).
- [ ] **Step 7: Run.** `npm test -- derive applyDerivation` → PASS.
- [ ] **Step 7a: Pin the accepted re-import behaviour** in `applyDerivation.test.ts`: `it('a checked line whose key changed is removed and the new key arrives unchecked')`: stored checked row `name:boneless chicken thigh`, projection has only `name:chicken thigh` → one DELETE for the old row, one INSERT with `is_checked` 0. Tim accepted this (spec §3); the test makes it deliberate. It should already pass. If it doesn't, stop and report rather than change `applyDerivation`.
- [ ] **Step 8: Failing migration test** `it('v8 rewrites product keys to generic-name keys')`. Seed v7 with products `p1 'Chicken breast'` (and `p2 'Chicken breast'`), `item_category_map` rows `product:p1` (Meat & Poultry, `2026-01-01`) and `product:p2` (Frozen, `2026-02-01`), and `shopping_items` derived rows in plan `w1`: `product:p1` checked and `product:p2` unchecked. After `runMigrations`:
  - `item_category_map` has exactly one `name:chicken breast` row with category `Frozen` (later `updated_at` wins) and no `product:` keys.
  - `shopping_items` in `w1` has one `name:chicken breast` row, the **unchecked** one.
  - a `product:p9` key whose product doesn't exist is rewritten from the row's own `name` (`ItemKey.fromName(name)`) for shopping items, and **deleted** from `item_category_map`.
- [ ] **Step 9: Run.** FAIL.
- [ ] **Step 10: Implement** `rewriteProductKeys(db)` in `migrations.ts`, called inside the v8 block after the ALTERs. Process `item_category_map` first, then `shopping_items`. Delete losing rows **before** updating keys: `idx_shopping_item_key` is unique on `(plan_id, item_key)`. The migration does **not** call Planning (vet F4). Instead `runMigrations` returns `{ fromVersion }`, and `DatabaseProvider` calls `reDeriveActivePlan(database)` once when `fromVersion < 8`. Add `it('re-derives once after upgrading past v8, and not on a later launch')` to `DatabaseProvider.test.tsx`.
- [ ] **Step 11: Run all.** `npm test` → PASS (including `derivationTriggers.test.ts`). `npx tsc --noEmit` → clean.
- [ ] **Step 12: Commit.** `feat(catalog): merge shopping lines by generic name; v8 rewrites product keys`

---

### Task 3: Shared recipe coercion and upsert; plan import uses them

**Files:**
- Create: `lib/import/recipe.ts`
- Create: `lib/import/upsertRecipes.ts`
- Modify: `lib/import/transform.ts` (use `toRecipeRow`)
- Modify: `lib/import/validate.ts` (reject library files)
- Modify: `hooks/useImport.ts` (use `upsertRecipes`)
- Test: `__tests__/lib/import/recipe.test.ts`, `__tests__/lib/import/upsertRecipes.test.ts`, `__tests__/lib/import/validate.test.ts`, `__tests__/lib/import/transform.test.ts`

**Interfaces:**
- Produces (`lib/import/recipe.ts`):
  - `export type IngredientInput = { item: string; amount: string | Amount; product_id?: string; item_name?: string }`
  - `export type RecipeInput = Omit<LibraryRecipe, 'ingredients'> & { ingredients: IngredientInput[] }`
  - `export function toRecipeRow(r: RecipeInput, now: string): RecipeRow`: `source: 'imported'`, `is_favourite: 0`, `notes: r.notes ?? null`, provenance from `r` (`?? null`), all `image_*` columns `null`.
  - `export function carryItemNames(incoming: Ingredient[], stored: Ingredient[]): Ingredient[]`: an incoming ingredient without `item_name` takes it from the stored ingredient whose `item.trim()` is equal.
- Produces (`lib/import/upsertRecipes.ts`):
  - `export interface UpsertResult { added: string[]; updated: string[] }`
  - `export async function upsertRecipes(db: SQLiteDatabase, rows: RecipeRow[]): Promise<UpsertResult>`. Runs inside the caller's transaction and does not BEGIN or COMMIT itself.

- [ ] **Step 1: Failing coercion tests** (`recipe.test.ts`): keeps `item_name`, `product_id`; trims `item_name` and drops it when empty; a string amount is parsed (existing behaviour); provenance passes through; `notes` seeds from the file; a recipe without `image_slug` is accepted; `carryItemNames` copies by exact trimmed `item` and leaves an incoming `item_name` alone.
- [ ] **Step 2: Run.** FAIL. **Step 3: Implement** `recipe.ts`; `transformPlan` maps recipes with `toRecipeRow` (delete its private `coerceIngredient`). Existing `transform.test.ts` stays green.
- [ ] **Step 4: Failing upsert tests** (`upsertRecipes.test.ts`, mocked db as in `usePlanRecipes.test.ts`):
  - a new id → INSERT, returned in `added`.
  - an existing id → UPDATE whose SQL contains `COALESCE(?, source_url)`, `COALESCE(?, creator)`, `COALESCE(?, completeness)` and does **not** mention `is_favourite`, `notes`, `created_at`, `image_file`, `image_source`, `image_url`; returned in `updated`.
  - an existing id whose stored ingredients have `item_name` and incoming ones don't → the written `ingredients_json` has the carried names.
- [ ] **Step 5: Run.** FAIL. **Step 6: Implement** `upsertRecipes` (one `SELECT id, ingredients_json FROM recipes WHERE id IN (…)` up front, then insert or update per row).
- [ ] **Step 7: Failing validator test** (`validate.test.ts`): `validatePlan({ kind: 'recipe_library', … })` throws `ValidationError` with message `This is a recipes file. Use Import recipes on the Recipes tab.`. Run → FAIL. Implement → PASS.
- [ ] **Step 8:** `useImport` replaces its recipe loop with `await upsertRecipes(db, recipes)`. Run `npm test` → PASS.
- [ ] **Step 9: Commit.** `refactor(import): one recipe coercion and upsert for both importers; keep item names and provenance`

---

### Task 4: Recipe library validator and Import recipes

**Files:**
- Create: `lib/import/validateLibrary.ts`
- Create: `hooks/useImportRecipes.ts`
- Modify: `app/(tabs)/recipes.tsx` (header row with button; empty state)
- Modify: `components/ui/EmptyState.tsx` (optional second action)
- Test: `__tests__/lib/import/validateLibrary.test.ts`, `__tests__/hooks/useImportRecipes.test.ts`

**Interfaces:**
- Consumes: `toRecipeRow`, `upsertRecipes`, `UpsertResult` (Task 3); `ValidationError` (`lib/import/validate.ts`); `ImportStatus` (export it from `hooks/useImport.ts`).
- Produces:
  - `export function validateRecipeLibrary(data: unknown): asserts data is RecipeLibrary`
  - `export function useImportRecipes(onSuccess?: () => void): { importRecipes: () => Promise<void>; status: ImportStatus }`
  - `EmptyState` gains `onImportRecipes?: () => void` → a `Pill` labelled `Import recipes`, icon `book-outline`.
  - Task 8 hooks in after the commit: `useImportRecipes` calls `fetchRecipeImages` (Task 8) with `{ recipeId, imageUrl }[]`. Leave a clearly named seam: build that list here as `imageRequests` and pass it to a no-op until Task 8.

- [ ] **Step 1: Failing validator tests.** Messages exactly:
  - no `kind` / wrong `kind`: `This is a meal plan file. Import it as a plan, not recipes.`
  - `recipes` missing, not an array, or empty: `No recipes in this file.`
  - per-recipe: `Recipe "<id or #index>": <field> <problem>`. Cover `title` missing, `meal_type` not one of the four, `servings` ≤ 0 (`servings must be above 0`), calories/protein/prep/cook not numbers, `ingredients` not an array, an ingredient missing `item`, `completeness` not one of the six.
  - duplicate id: `Recipe "beef_stew" appears twice.`
  - a valid file with zero-ingredient recipes passes.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Failing hook tests** (mock `expo-document-picker` and `expo-file-system` as `useBackup.test.ts` does; mock `reDeriveActivePlan`):
  - success: runs `BEGIN`, upserts, `COMMIT`; makes **no** write to `weekly_plans` or `shopping_items`; status `Added 1 recipe, updated 2.` (singular/plural per count).
  - re-derives when an **updated** id is in the active plan's `plan_recipes`; doesn't when none is; doesn't for added-only.
  - an invalid file → `ROLLBACK` is never needed (nothing begun); status is the validator's message.
  - a DB failure mid-upsert → `ROLLBACK`, status `Database error — please try again`.
  - calls `bumpPlanVersion` after commit.
- [ ] **Step 6: Run** → FAIL. **Step 7: Implement** `useImportRecipes`, reusing `useImport`'s pick/copy/parse steps. Extract them into `readPickedJson(): Promise<unknown | 'cancelled'>` in `lib/import/readPickedJson.ts` and use it from both hooks. **Step 8: Run** → PASS.
- [ ] **Step 9: Wire the UI.** `recipes.tsx`: a header row above the list with `Recipes` (`AppText` extrabold xl) and a small `Import recipes` button styled like the Plan tab's `New plan` pill. Show `status.message` under the header while non-idle (error in the error colour). Empty library: `<EmptyState onImport={() => router.push('/settings')} onImportRecipes={importRecipes} />`.
- [ ] **Step 10: Run** `npm test` and `npx tsc --noEmit` → PASS.
- [ ] **Step 11: Commit.** `feat(recipes): import a recipe library without touching the plan`

---

### Task 5: Add several recipes at once

**Files:**
- Modify: `hooks/usePlanRecipes.ts`
- Test: `__tests__/hooks/usePlanRecipes.test.ts`

**Interfaces:**
- Produces: `addRecipes(picks: { recipeId: string; targetServes: number }[]): Promise<void>`. Inserts each with increasing `sort_order` after the current max, then reloads and re-derives **once**. `addRecipe` stays and delegates to it.

- [ ] **Step 1: Failing tests:** three picks → three `INSERT OR REPLACE INTO plan_recipes` with `sort_order` 0,1,2 on an empty plan; `reDeriveActivePlan` called exactly once; an empty array does nothing.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit.** `feat(plan): add several recipes with one re-derivation`

---

### Task 6: Picker search and multi-select

**Files:**
- Modify: `components/RecipePickerSheet.tsx`
- Modify: `components/SelfBuiltPlanView.tsx`
- Create: `lib/recipes/search.ts`
- Create: `lib/recipes/completeness.ts`
- Test: `__tests__/components/RecipePickerSheet.test.tsx`, `__tests__/lib/recipes/search.test.ts`, `__tests__/lib/recipes/completeness.test.ts`

**Interfaces:**
- Consumes: `addRecipes` (Task 5).
- Produces:
  - `export function searchRecipes<T extends SearchableRecipe>(recipes: T[], query: string): T[]`, with `SearchableRecipe = { title: string; ingredients: { item: string; item_name?: string }[] }`. Fuse.js keys: `title` (weight 2), `ingredients.item`, `ingredients.item_name`; `threshold: 0.35`; `ignoreLocation: true`. A blank query returns the input unchanged.
  - `PickableRecipe` gains `ingredients: { item: string; item_name?: string }[]`, `completeness: RecipeCompleteness | null`, `image_file: string | null` (the last for Task 9).
  - `export function completenessLabel(c: RecipeCompleteness | null): string | null`. Returns `null` for `null`, `'full'` and `'creator_site'`, and otherwise: `method_filled` → `Method written by Claude`, `amounts_missing` → `Amounts missing`, `amounts_estimated` → `Amounts estimated`, `incomplete` → `Incomplete recipe`.
  - `RecipePickerSheet` props: replace `onPick` with `onAdd: (picks: { recipeId: string; targetServes: number }[]) => void`. Keep `visible`, `recipes`, `alreadyInPlan`, `onClose`.

- [ ] **Step 1: Failing search and label tests:** each `completenessLabel` mapping; `'chicken'` finds `Marry me chicken` by title; `'cottage'` finds `Egg bake bites` by an ingredient `item_name` of `cottage cheese`; blank query returns all in input order.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Failing sheet tests** (replace the single-pick tests):
  - typing in `Search recipes or ingredients` shows a flat result list without meal-type headers.
  - tapping rows toggles them; footer reads `Add 2 recipes`; disabled with 0 selected and reads `Add recipes`; `Add 1 recipe` for one.
  - pressing the footer calls `onAdd` with each pick's `targetServes` equal to its `servings`, in tap order.
  - selection survives searching and clearing *(Review Focus 1)*.
  - a query with no matches shows `No recipes match "zzz"` *(Review Focus 5)*.
  - rows already in the plan show `In plan`, can't be toggled.
  - closing without pressing the footer calls `onAdd` never; selection resets next time the sheet opens.
  - a recipe with completeness `amounts_estimated` shows `Amounts estimated` after its serves.
- [ ] **Step 6: Run** → FAIL. **Step 7: Implement.** Keep the 80% sheet height and the search field style from `app/(tabs)/catalog.tsx`. `SelfBuiltPlanView` passes the new fields and calls `addRecipes`, closing the sheet after. **Step 8: Run** → PASS.
- [ ] **Step 9: Commit.** `feat(plan): search the library and add several recipes from the picker`

---

### Task 7: Where a recipe came from

**Files:**
- Modify: `app/recipe/[id].tsx`
- Modify: `components/RecipeCard.tsx`
- Test: `__tests__/screens/recipe-detail.test.tsx`, `__tests__/components/RecipeCard.test.tsx`

**Interfaces:**
- Consumes: `completenessLabel` (Task 6).

- [ ] **Step 1: Failing tests:** recipe screen shows `@hermanathome · Open original` when both `creator` and `source_url` are set, `Open original` alone without a creator, nothing without `source_url`; pressing it calls `WebBrowser.openBrowserAsync(source_url)` (`expo-web-browser`, already a dependency); the label appears on the screen and on `RecipeCard`; nothing appears for `full`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Put the link under the title inside `GreenHeader`, with the label as a small muted line. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit.** `feat(recipes): show where a recipe came from and how complete it is`

---

### Task 8: Download thumbnails at import

**Files:**
- Create: `lib/recipes/images.ts`
- Modify: `hooks/useImportRecipes.ts`, `hooks/useImport.ts` (call after commit)
- Modify: `package.json` (via `npx expo install expo-image-manipulator`)
- Test: `__tests__/lib/recipes/images.test.ts`, `__tests__/hooks/useImportRecipes.test.ts`

**Interfaces:**
- Produces (`lib/recipes/images.ts`):
  - `export const RECIPE_IMAGE_DIR = 'recipe-images'` (under `Paths.document`).
  - `export function recipeImageUri(imageFile: string | null): string | null`: the file URI if the file exists, else `null` (a backup restored on a new phone has the name and no file).
  - `export async function storeRecipeImage(sourceUri: string, recipeId: string): Promise<string>`: resize to 800 px on the long edge, JPEG compress 0.7, write `<recipeId>-<Date.now()>.jpg` into the directory, return the filename.
  - `export async function deleteRecipeImage(imageFile: string | null): Promise<void>`: no-op if missing.
  - `export interface ImageRequest { recipeId: string; imageUrl: string }`
  - `export async function fetchRecipeImages(db: SQLiteDatabase, requests: ImageRequest[], onProgress?: (done: number, total: number) => void): Promise<{ saved: number; failed: number }>`. Skips a recipe whose `image_source = 'user'`, and one whose stored `image_url` equals the request's. Downloads at most 2 at a time into `Paths.cache`. On success: `storeRecipeImage`, then `UPDATE recipes SET image_file = ?, image_source = 'imported', image_url = ?`, delete the previous file and the temp file.

- [ ] **Step 1: Failing tests** (mock `expo-file-system` and `expo-image-manipulator`):
  - a user-sourced recipe is skipped; an unchanged URL is skipped; a changed URL replaces the file and deletes the old one.
  - a non-2xx response, or a content type not starting `image/`, counts as failed and leaves no file in the image directory *(Review Focus 2)*.
  - a resize that throws leaves no file in the image directory and deletes the temp download *(Review Focus 3)*.
  - concurrency never exceeds 2 (count in-flight downloads in the mock).
  - `recipeImageUri` returns `null` for a name whose file doesn't exist.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** after reading the SDK 56 `expo-file-system` and `expo-image-manipulator` pages. **Step 4: Run** → PASS.
- [ ] **Step 5: Failing hook tests:** after commit, status reads `Added 41 recipes, updated 13. Fetching pictures…` while images run, then `Added 41 recipes, updated 13.` with ` 3 pictures couldn't be downloaded.` appended when `failed > 0` (`1 picture couldn't` when one). Recipes without `image_url` don't produce a request. A plan import with `image_url`s also fetches them.
- [ ] **Step 6: Run** → FAIL. **Step 7: Implement.** **Step 8: Run** `npm test` → PASS.
- [ ] **Step 9: Commit.** `feat(recipes): download recipe pictures at import`

---

### Task 9: Show thumbnails; Tim picks his own

**Files:**
- Create: `components/RecipeThumb.tsx`
- Modify: `components/RecipeCard.tsx`, `components/RecipePickerSheet.tsx`, `components/PlanRecipeList.tsx`, `components/SelfBuiltPlanView.tsx`, `app/recipe/[id].tsx`
- Modify: `hooks/useRecipes.ts` (`setImage`, `removeImage`)
- Modify: `app.json` (expo-image-picker plugin with permission strings), `package.json` (`npx expo install expo-image-picker`)
- Test: `__tests__/components/RecipeThumb.test.tsx`, `__tests__/hooks/useRecipes.test.ts`, `__tests__/screens/recipe-detail.test.tsx`

**Interfaces:**
- Consumes: `recipeImageUri`, `storeRecipeImage`, `deleteRecipeImage` (Task 8).
- Produces:
  - `<RecipeThumb imageFile={string | null} size={number} />`: square image with `radius.sm` corners, or a plain placeholder (cream-dark fill with a `restaurant-outline` icon at 40% of size, colours from `constants/tokens`).
  - `useRecipes().setImage(recipeId: string, sourceUri: string): Promise<void>`: `storeRecipeImage` → `UPDATE … image_file = ?, image_source = 'user'` → delete the old file → `bumpPlanVersion`.
  - `useRecipes().removeImage(recipeId: string): Promise<void>`: clears `image_file`, `image_source`, `image_url` and deletes the file.
  - `PlanRecipeEntryView` gains `imageFile: string | null`.

- [ ] **Step 1: Failing tests:** `RecipeThumb` renders an image for an existing file and the placeholder for `null` and for a missing file; `setImage` writes `image_source = 'user'` and deletes the previous file; `removeImage` clears all three columns; the recipe screen opens an action sheet (`Alert` with buttons `Choose photo`, `Take photo`, `Remove photo`, `Cancel`) when the header picture is pressed; `Remove photo` is absent when there is no picture.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Read the SDK 56 `expo-image-picker` page first. Use `launchImageLibraryAsync` / `launchCameraAsync` with `allowsEditing: true, aspect: [1, 1]`, and request permissions first. The app.json plugin entry: `["expo-image-picker", { "photosPermission": "Choose a photo for a recipe.", "cameraPermission": "Take a photo of a recipe." }]`. Sizes: 160 on the recipe screen header, 56 on `RecipeCard`, 40 in picker rows and on `PlanRecipeList`.
- [ ] **Step 4: Run** `npm test`, `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit.** `feat(recipes): recipe thumbnails, and choosing your own`

---

### Task 10: The contract Claude writes to

**Files:**
- Create: `regenerate/recipe_library.schema.json`
- Create: `regenerate/HOW_TO_CAPTURE_RECIPES.md`
- Modify: `regenerate/meal_plan.schema.json` (optional `item_name` on ingredients; optional `source_url`, `creator`, `completeness`, `image_url`, `notes` on recipes; version 1.4)
- Modify: `regenerate/HOW_TO_REGENERATE.md` (1.4 changelog entry; reuse `item_names` from the context export)
- Modify: `lib/exportContext.ts`
- Test: `__tests__/lib/exportContext.test.ts`, `__tests__/lib/import/validateLibrary.test.ts`

**Interfaces:**
- Produces: `buildClaudeContext` output gains `item_names: string[]` (trimmed, deduplicated by `normaliseItemName` — Catalog's rule, vet F2 — keeping the first spelling seen, sorted: every ingredient `item_name` in the library plus every `products.item_name`) and `recipes: LibraryRecipe[]` (the whole library, including `item_name`s, provenance and `notes`, and without `image_*` or `is_favourite`).

- [ ] **Step 1: Failing tests:** `item_names` merges ingredient and product names, `'Chicken breast'`, `'chicken breast'` and `'chicken breast (skinless)'` appear once; `recipes` round-trips through `validateRecipeLibrary` when wrapped as `{ schema_version: 'recipes-1.0', kind: 'recipe_library', recipes }`; existing `purchases` output unchanged.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Write the schema and capture doc.** Both the capture doc and `HOW_TO_REGENERATE.md` state the prep rule (spec §8, DOMAIN.md): `item` is the ingredient as you'd recognise it, with no prep (`"Spring onion"`, not `"Spring onions, sliced"`); prep and allocation asides go in the method, gathered into a first step starting `Prep:`; include a before/after example. The schema mirrors `validateRecipeLibrary` exactly (same required fields, enums and `kind` const). The capture doc covers: stable snake_case ids (reuse an id for the same dish, new id for a new dish); the six completeness values and when to use each; always estimate calories, protein, serves and times, flag it in `completeness` and `notes`; a missing amount is `{ "kind": "note", "text": "amount unknown" }`; °C and metric; `item_name` rules (lowercase, singular, generic, no prep or brand, **reuse a name from `item_names` in the context export whenever one fits**); `image_url` is the reel's cover URL, and the file must be imported within a day or two because those URLs expire; validate with `ajv validate -s recipe_library.schema.json -d recipe_library.json --spec=draft2020`.
- [ ] **Step 6: Verify.** Build a two-recipe sample at `regenerate/recipe_library.example.json` and run the ajv command → valid. Run `npm test` → PASS.
- [ ] **Step 7: Commit.** `docs(regenerate): recipe library schema, capture guide, item names in the context export`

---

### Task 11: Shares-items hint

**Files:**
- Create: `lib/plan/overlap.ts`
- Modify: `components/RecipePickerSheet.tsx`, `components/SelfBuiltPlanView.tsx`
- Test: `__tests__/lib/plan/overlap.test.ts`, `__tests__/components/RecipePickerSheet.test.tsx`

**Interfaces:**
- Consumes: `ItemKey.fromIngredient`, `ProductItemName` (Task 2); `useProducts().getAll()`.
- Produces:
  - `export const PANTRY_STAPLE_KEYS: ReadonlySet<ItemKey>`: `fromName` of `water, salt, pepper, black pepper, oil, olive oil, cooking spray`.
  - `export function planItemKeys(recipes: { ingredients: Ingredient[] }[], productItemName: ProductItemName): Set<ItemKey>`
  - `export function sharedItems(candidate: { ingredients: Ingredient[] }, planKeys: Set<ItemKey>, productItemName: ProductItemName): { count: number; names: string[] }`: distinct non-staple keys of the candidate present in `planKeys`; `names` are each key's generic name or raw `item`, in ingredient order.
  - `RecipePickerSheet` gains `shared: Record<string, { count: number; names: string[] }>` (by recipe id; empty when the plan is empty).

- [ ] **Step 1: Failing tests:** staples never count; an ingredient repeated in the candidate counts once; a product-tagged plan ingredient matches an untagged candidate with the same generic name; zero overlap → `{ count: 0, names: [] }`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Failing sheet tests:** a `Shares items with your plan` section lists at most 5 recipes with count ≥ 2, highest first, ties by title, each showing `Shares 3 · spinach, cottage cheese, egg` (first three names); rows elsewhere show `Shares 1` when count ≥ 1; the section is absent when `shared` is empty; it's hidden while a search query is non-blank; selecting a recipe doesn't change the counts.
- [ ] **Step 6: Run** → FAIL. **Step 7: Implement.** `SelfBuiltPlanView` loads products once via `getAll()` into a `Map` for `productItemName`, computes `planItemKeys` from the plan's recipes, and memoises `shared`. **Step 8: Run** `npm test`, `npx tsc --noEmit` → PASS.
- [ ] **Step 9: Commit.** `feat(plan): show which recipes share items with your plan`

---

### Task 12: Set a generic name on the ingredient sheet

Can run any time after Task 3. It must land before the branch merges, because until it does, editing an imported ingredient wipes its `item_name`.

**Files:**
- Modify: `components/IngredientSheet.tsx`
- Test: `__tests__/components/IngredientSheet.test.tsx`, `__tests__/hooks/useRecipeIngredients.test.ts`

**Interfaces:**
- Consumes: `Ingredient.item_name` (Task 1).
- Produces: `IngredientSheet`'s `onSave` ingredient now carries `item_name` when set. `Props` unchanged.

- [ ] **Step 1: Failing tests:**
  - a **Generic name** field shows the linked product's `item_name` (`existingEntry.item_name`) when present, else `initialIngredient.item_name`, else empty.
  - editing an ingredient that has `item_name: 'spring onion'` and saving without touching the field → `onSave` ingredient has `item_name: 'spring onion'` (it is not wiped).
  - a blank field saves without `item_name`.
  - creating a product with the field set to `chicken thigh` → `nutrition.item_name === 'chicken thigh'`; with it blank → today's lowercased ingredient name.
  - `useRecipeIngredients.updateIngredient` with a changed `item_name` re-derives (existing trigger, assert it still fires).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Place the field under the ingredient name. Helper text: `What you'd buy, e.g. spring onion`. **Step 4: Run** `npm test`, `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit.** `feat(recipes): set an ingredient's generic name, and keep it when editing`

---

## Not in this plan

- **Deleting a recipe deletes its image file** (spec §9). The app has no recipe-delete path today. When one is added, it calls `deleteRecipeImage`.
