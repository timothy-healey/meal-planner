import type { RecipeDraft } from './types';
import { parseIngredientLine } from './ingredientLine';
import { checkIngredients, emptyDraft } from './recipeText';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

function clean(v: unknown): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function firstNumber(v: unknown): number | null {
  const m = clean(list(v)[0]).match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** "PT1H26M" as 86. */
function minutes(v: unknown): number | null {
  const m = clean(v).match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/);
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

function findRecipe(v: unknown): Json | null {
  if (Array.isArray(v)) {
    for (const x of v) { const r = findRecipe(x); if (r) return r; }
    return null;
  }
  if (!isObject(v)) return null;
  return list(v['@type']).includes('Recipe') ? v : findRecipe(v['@graph']);
}

function steps(v: unknown): string[] {
  return list(v).flatMap((s) => (isObject(s)
    ? (s.itemListElement ? steps(s.itemListElement) : [clean(s.text ?? s.name)])
    : [clean(s)])).filter(Boolean);
}

/** The recipe data many sites embed for search engines, as a draft. Null when there is none. */
export function parseRecipePage(html: string, tablespoonMl?: number): RecipeDraft | null {
  let recipe: Json | null = null;
  for (const [, body] of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { recipe = findRecipe(JSON.parse(body)); } catch { continue; } // sites do ship broken blocks
    if (recipe) break;
  }
  if (!recipe) return null;

  const image = list(recipe.image)[0];
  const author = list(recipe.author)[0];
  const nutrition = isObject(recipe.nutrition) ? recipe.nutrition : {};
  const servings = firstNumber(recipe.recipeYield);
  const source_url = clean(recipe.url);
  const creator = clean(isObject(author) ? author.name : author);
  const image_url = clean(isObject(image) ? image.url : image);
  return {
    ...emptyDraft(),
    title: clean(recipe.name) || null,
    servings,
    prep_minutes: minutes(recipe.prepTime),
    cook_minutes: minutes(recipe.cookTime),
    calories_per_serve: firstNumber(nutrition.calories),
    protein_per_serve_g: firstNumber(nutrition.proteinContent),
    ingredients: checkIngredients(
      list(recipe.recipeIngredient).map(clean).filter(Boolean).map((l) => parseIngredientLine(l, tablespoonMl)), servings),
    method_steps: steps(recipe.recipeInstructions),
    ...(source_url ? { source_url } : {}),
    ...(creator ? { creator } : {}),
    ...(image_url ? { image_url } : {}),
  };
}
