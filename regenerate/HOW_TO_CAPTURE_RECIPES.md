# How to Capture Recipes

Recipes come from saved Instagram reels. In a Claude chat, paste the reels (or
their captions and links) with the files below, and Claude writes one file,
`recipe_library.json`, that the app imports under Recipes.

## Files to attach

1. **`recipe_library.schema.json`**: REQUIRED. The structure the output MUST follow exactly.
2. **`recipe_library.example.json`**: optional. Two finished recipes to copy the style from.
3. **`claude_context.json`**: strongly recommended. In the app, go to Settings, "Copy
   context for Claude", and paste the result as a file. Its `item_names` list holds every
   generic name the app already knows, and its `recipes` list is the whole library
   (so Claude can reuse ids and spot duplicates).

## The file

```json
{ "schema_version": "recipes-1.0", "kind": "recipe_library", "recipes": [ ... ] }
```

`kind` must be exactly `"recipe_library"`. A meal plan file is a different thing and
is rejected by the recipes importer.

## Rules

### Ids
- `id` is lowercase snake_case and stable: `lemon_chicken_traybake`.
- The same dish again (same reel recaptured, or a fix to a recipe already in the
  library) reuses its id, so the import updates the recipe.
- A new dish gets a new id. Never reuse an id for a different dish.

### Optional fields: omit, never null
Every optional field you don't know is left out. **Never write `null`**: the schema
and the app both reject it. This covers `source_url`, `creator`, `completeness`,
`image_url`, `notes`, and `item_name` on an ingredient.

### Always estimate the required numbers
`servings`, `calories_per_serve`, `protein_per_serve_g`, `prep_minutes` and
`cook_minutes` are required. If the reel doesn't say, estimate them. Then say so:
set `completeness` to reflect it and put what you estimated in `notes`.

### Completeness
Set `completeness` to one of these six values:

| Value | Use when |
| --- | --- |
| `full` | The reel or caption gave every amount and the full method. |
| `creator_site` | The detail came from the creator's own site or pinned recipe. |
| `method_filled` | Amounts were given but the method was missing or thin and you wrote the steps. |
| `amounts_missing` | Amounts are missing and you left them as `amount unknown`. |
| `amounts_estimated` | Amounts were missing and you estimated them. Say which in `notes`. |
| `incomplete` | Something essential is still missing. Say what in `notes`. |

If more than one fits, pick the one that tells Tim most about how far to trust the
recipe, and use `notes` for the rest.

### Amounts
- Metric only: g, kg, mL, L. Temperatures in °C. Never cups, tbsp, tsp, oz, lb or °F:
  convert before writing.
- Each ingredient's `amount` is one of:
  - `{ "kind": "measured", "value": 400, "unit": "g" }` (unit is `g`, `kg`, `mL`, `L` or `unit`)
  - `{ "kind": "custom", "value": 3, "unit": "cloves" }` for cooking-speak units
  - `{ "kind": "note", "text": "to taste" }` for unmeasured items
- A missing amount is written exactly as `{ "kind": "note", "text": "amount unknown" }`.
  Don't guess silently and don't leave the amount out.

### Ingredient names carry no prep
`item` is the ingredient as you'd recognise it, with no prep: `"Spring onion"`, not
`"Spring onions, sliced"`. Prep (sliced, cubed, shredded) and allocation asides
("reserve ~400g for wraps") go in the method, gathered into a **first step that
starts `Prep:`**.

Before:

```json
{ "item": "Spring onions, sliced", "amount": { "kind": "custom", "value": 3, "unit": "whole" } },
{ "item": "Chicken breast, cubed (reserve ~400g for wraps)", "amount": { "kind": "measured", "value": 800, "unit": "g" } }
"method_steps": [ "Fry the chicken until golden.", "Stir through the spring onions." ]
```

After:

```json
{ "item": "Spring onion", "item_name": "spring onion", "amount": { "kind": "custom", "value": 3, "unit": "whole" } },
{ "item": "Chicken breast", "item_name": "chicken breast", "amount": { "kind": "measured", "value": 800, "unit": "g" } }
"method_steps": [
  "Prep: slice the spring onions. Cube the chicken and set aside ~400g for wraps.",
  "Fry the chicken until golden.",
  "Stir through the spring onions."
]
```

### `item_name` (the generic name)
Give every ingredient an `item_name`: the plain thing you buy. The app merges
shopping lines on it.
- Lowercase, singular, generic.
- No prep, no brand, no quantity: `"chicken breast"`, `"spring onion"`, `"greek yoghurt"`.
- **Reuse a name from `item_names` in the context export whenever one fits.** Exact
  matching is what makes shopping lines merge across separate chats, so
  `"chicken breast"` beats a fresh `"chicken breast fillet"`.
- Only invent a new name when nothing in `item_names` fits.

### Pictures and links
- `source_url` is the reel or creator page. `creator` is the handle, e.g. `"hermanathome"`.
- `image_url` is the reel's cover image URL. Those URLs expire, so **import the file
  within a day or two** of capturing it, or the app can't download the picture.
  (The recipe still imports; you can pick a picture yourself later.)

### Method
`method_steps` is an ordered list of short steps. First step starts `Prep:` when
there is any prep. Use °C for oven and pan temperatures.

## Validate before you import

Ask Claude to check the file against the schema, or run it yourself:

```bash
npx --yes ajv-cli@5 validate -s recipe_library.schema.json -d recipe_library.json --spec=draft2020
```

(or `ajv validate -s recipe_library.schema.json -d recipe_library.json --spec=draft2020`
if `ajv-cli` is installed). If it fails, paste the errors back into the same chat.

## Backfilling old recipes

Recipes captured before this guide carry prep in their names and have no
`item_name`. Attach `claude_context.json`, ask Claude to re-emit its `recipes`
list with clean ingredient names, `item_name` on every ingredient and a `Prep:`
first step, and import the result. Matching ids update the existing recipes.
