---
id: vet-recipe-library-import-2026-12-16
target: docs/superpowers/specs/2026-12-16-recipe-library-import-design.md
verb: vet
lens: strategic · vet · workshop
date: 2026-12-16
---

# Vet: recipe library import

A check of the recipe library spec before it's built. It covers DDD soundness
only: boundaries, language, and *Refactor before you add*. It also reads the
implementation plan (`docs/superpowers/plans/2026-12-16-recipe-library-import.md`),
because several of the findings land there.

Signals are from `reference/signals/E-design-stage.md` (§E).

**Summary.** The spec is sound where it matters most. `ItemKey` stays Catalog's,
and both importers share one recipe coercion and one upsert instead of each
growing its own: refactor before you add, done right. Six findings, none high.
The three medium ones are all about the new **generic name**: what the term
means, who owns its comparison rule, and whether Recipes' own edit surface can
set it. Tim answered both open questions. All six are resolved in the spec and
the plan.

---

### F1 [medium] contradicts-domain — `item_name` becomes the merge key, and it already means two things

**What.** Spec §1 and §4 make `item_name` the field that merges shopping lines.
DOMAIN.md calls it "the loose link back to an ingredient", which is weaker than
merge identity. Purchasing also has an `item_name` column that holds the
shopping line's name at the time of purchase, not a generic name
(`components/ReviewItemSheet.tsx:185`, `item_name: item.name`).

**Why it matters.** One word, one meaning per context. The Purchasing use is a
different context, so it may differ, but only if that's written down.
Otherwise someone joins `purchase_history.item_name` to `products.item_name`
expecting the same thing.

**Amendment.** Add a glossary entry to DOMAIN.md. **Generic name**
(`item_name` on products and ingredients) is what lines merge on, and Catalog
owns its comparison rule. `purchase_history.item_name` is the *line name at
purchase*, a different concept that happens to share the column name. Not
renamed: a migration and a backup change for no user benefit. The same edit
fixes stale DOMAIN.md lines.

**Status:** resolved — DOMAIN.md amended; spec §4 references it.

### F2 [medium] unowned-shared-type — the generic-name vocabulary has two equality rules

**What.** Generic names live as text in ingredients, products and the Claude
export (spec §8). The plan's export deduplicates case-insensitively (plan
Task 10), but merging uses `normaliseItemName`, which also drops parentheticals
and punctuation (`lib/catalog/normalise.ts`). So the export could offer Claude
"spring onion" and "spring onion (green)" as two names that the app treats as one.

**Why it matters.** It's a shared vocabulary with no single owner, so its
consumers will drift apart.

**Friction.** The architect proposed a `grocery_items` table that products
belong to. The engineer objected: the only thing a table buys is renaming a
generic name everywhere at once, which nobody needs yet. They converged on
refactor before you add.

**Amendment.** Generic names stay plain text. Catalog owns the one comparison
rule, `normaliseItemName` via `ItemKey`. The export deduplicates with that rule.
Revisit a table if renaming a generic name across recipes becomes a real need.
*(Tim confirmed.)*

**Status:** resolved — spec §8 and plan Task 10 amended.

### F3 [medium] contradicts-domain — Recipes' own edit surface can't set a generic name

**What.** In the design conversation, Tim was told he could change an
ingredient's generic name on the recipe screen. The spec dropped it. Worse,
`IngredientSheet` saves `{ item, amount }` only (`components/IngredientSheet.tsx:268`),
so editing an imported ingredient **wipes** its `item_name`. And a product made
from the sheet takes `item_name = ingredient name, lowercased` (`:259`), which
carries prep text into the Catalog.

**Why it matters.** The concept would exist in Recipes' data but not in
Recipes' language. Hand-added ingredients would never merge, and any edit
would silently break merging for that ingredient.

**Amendment.** The ingredient sheet gets a **Generic name** field. It's filled
from the linked product's `item_name` when there is one. Saving keeps it on the
ingredient and uses it as a new product's `item_name`. Editing re-derives
through the existing ingredient-edit trigger. *(Tim confirmed.)*

**Status:** resolved — spec §10 added; plan Task 12 added.

### F4 [low] cross-boundary-dependency — the migration calls Planning

**What.** Plan Task 2, step 10 has `runMigrations` call `reDeriveActivePlan`,
so the database layer would import Planning.

**Friction.** The engineer said "it's one call". The architect answered that
it's one call which reverses the direction of the dependency, and that the
integration test would then need every plan table seeded.

**Amendment.** `runMigrations` returns `{ fromVersion }`. `DatabaseProvider`
re-derives once when `fromVersion < 8`.

**Status:** resolved — plan Task 2 amended.

### F5 [low] off-language-naming — "staples" vs the domain's "pantry staples"

**What.** Spec §7 introduces "staples". The domain already says pantry staple
(`PantryStaple`, `assumed_pantry`, `meal_plan.types.ts:12,108`). Neither is
persisted, so a fixed list is still the right mechanism; only the name is off.

**Amendment.** `PANTRY_STAPLE_KEYS`.

**Status:** resolved — spec §7 and plan Task 11 amended.

### F6 [low] unowned-shared-type — recipe images in a generic folder

**What.** Plan Task 8 puts `recipeImages.ts` under `lib/images/`, a name that
suggests a shared module. Recipes alone owns these images.

**Amendment.** `lib/recipes/images.ts`.

**Status:** resolved — plan Tasks 8, 9 amended.

---

## Raised during the vet: prep belongs in the method, not the ingredient name

Tim proposed that ingredient names carry no prep descriptors. "Spring onion"
is the ingredient with its amount; "slice the spring onions" is a method step.

The room agreed. Generic names make it *possible*, because merging no longer
depends on the raw name. The home cook voice added that a single **Prep** first
step suits a one-prep-day week (mise en place for the whole batch).
Allocation asides ("reserve ~400g for wraps") move to the method for the same
reason.

This reverses a recorded domain rule ("Ingredient names carry prep
instructions"). Tim's call is canon: DOMAIN.md is amended. It applies to new
captures and plans. Existing recipes keep their names until re-exported and
re-imported.

**Status:** resolved — DOMAIN.md, spec §8 and plan Task 10 amended.
