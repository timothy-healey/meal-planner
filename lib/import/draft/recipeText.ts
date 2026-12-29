import type { DraftIngredient, RecipeDraft } from './types';
import { parseIngredientLine, startsWithAmount, stripBullet } from './ingredientLine';

export function emptyDraft(): RecipeDraft {
  return {
    title: null, servings: null, prep_minutes: null, cook_minutes: null,
    calories_per_serve: null, protein_per_serve_g: null,
    ingredients: [], method_steps: [], notes: [], unsorted: [], ignored: [],
  };
}

type Section = 'top' | 'ingredients' | 'method' | 'notes' | 'ignored';

const HEADINGS: Record<string, Section> = {
  ingredients: 'ingredients', "what you'll need": 'ingredients', 'you will need': 'ingredients',
  method: 'method', instructions: 'method', directions: 'method', steps: 'method', preparation: 'method',
  introduction: 'notes', notes: 'notes', tips: 'notes', 'tips and variations': 'notes', variations: 'notes',
  'products featured in this recipe': 'ignored', faqs: 'ignored',
};

/** Whether two words differ by at most one letter swapped, missing or extra. */
function nearlySame(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

function headingOf(line: string): { section: Section; aside: string } | null {
  const m = line.match(/^([^:(]+?)\s*:?\s*(?:\(([^)]*)\))?\s*:?$/);
  if (!m) return null;
  const name = m[1].toLowerCase().replace('’', "'");
  const known = Object.keys(HEADINGS).find((h) => h === name || (h.length >= 6 && nearlySame(h, name)));
  return known ? { section: HEADINGS[known], aside: m[2] ?? '' } : null;
}

const minutes = (n: string, unit: string) => Number(n) * (/^h/i.test(unit) ? 60 : 1);
const TIME = String.raw`(\d+)\s*(mins?|minutes?|hours?|hrs?)`;

const FACTS: [RegExp, (d: RecipeDraft, m: RegExpMatchArray) => void][] = [
  [/^(?:serves|servings?|makes)\s*:?\s*(\d+)$/i, (d, m) => { d.servings = Number(m[1]); }],
  [/^(\d+)\s*(?:serves?|servings?)$/i, (d, m) => { d.servings = Number(m[1]); }],
  [new RegExp(String.raw`^prep\S*(?:\s+time)?\s*:?\s*${TIME}$`, 'i'), (d, m) => { d.prep_minutes = minutes(m[1], m[2]); }],
  [new RegExp(String.raw`^cook\S*(?:\s+time)?\s*:?\s*${TIME}$`, 'i'), (d, m) => { d.cook_minutes = minutes(m[1], m[2]); }],
  [new RegExp(`^${TIME}$`, 'i'), (d, m) => { d.cook_minutes ??= minutes(m[1], m[2]); }],
  [/^(?:calories\s*:?\s*)?(\d+)\s*(?:k?cals?|calories)$/i, (d, m) => { d.calories_per_serve = Number(m[1]); }],
  [/^calories\s*:?\s*(\d+)$/i, (d, m) => { d.calories_per_serve = Number(m[1]); }],
  [/^(\d+)\s*g\s+protein$/i, (d, m) => { d.protein_per_serve_g = Number(m[1]); }],
  [/^protein\s*:?\s*(\d+)\s*g$/i, (d, m) => { d.protein_per_serve_g = Number(m[1]); }],
];

/** Reads "444 cal | 41g protein" into the draft. False, changing nothing, unless every part is a fact. */
function readFacts(d: RecipeDraft, line: string): boolean {
  const found = line.split(/\s*[|·,]\s*/).filter(Boolean).map((part) => {
    for (const [pattern, apply] of FACTS) {
      const m = part.match(pattern);
      if (m) return () => apply(d, m);
    }
    return null;
  });
  if (found.length === 0 || found.includes(null)) return false;
  found.forEach((apply) => apply?.());
  return true;
}

const STEP_NUMBER = /^\d{1,2}\s*[.)]\s*(?=\D)/;
const BULLET = /^[•●▪*]\s*/;

/** A count above this many a serve is more likely a misread, such as "½" read as "12". */
const HIGH_PER_SERVE = 8;

/** Adds the checks that need the whole recipe: repeats, and counts too high for the serves. */
export function checkIngredients(ingredients: DraftIngredient[], servings: number | null): DraftIngredient[] {
  const seen = new Set<string>();
  return ingredients.map((ing) => {
    const key = stripBullet(ing.source).toLowerCase();
    const repeated = seen.has(key);
    seen.add(key);
    if (ing.check) return ing;
    if (repeated) return { ...ing, check: 'Listed twice' };
    const { amount } = ing;
    if (servings && amount.kind === 'measured' && amount.unit === 'unit' && amount.value > HIGH_PER_SERVE * servings) {
      return { ...ing, check: `${amount.value} looks high for ${servings} serve${servings === 1 ? '' : 's'}` };
    }
    return ing;
  });
}

/** Sorts a caption, copied page or recognised text into a recipe, using headings, numbering and amounts. */
export function parseRecipeText(text: string): RecipeDraft {
  const d = emptyDraft();
  const ingredientLines: string[] = [];
  let section: Section = 'top';
  let afterBlank = false;
  let numbered = false; // the method marks where its steps start
  let newStep = false;

  const addStep = (line: string, starts: boolean) => {
    if (starts || d.method_steps.length === 0) d.method_steps.push(line);
    else d.method_steps[d.method_steps.length - 1] += ` ${line}`;
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { afterBlank = true; continue; }
    const gap = afterBlank;
    afterBlank = false;

    const heading = headingOf(line);
    if (heading) {
      section = heading.section;
      if (heading.aside) readFacts(d, heading.aside);
      continue;
    }

    if (section === 'notes') { d.notes.push(line); continue; }
    if (section === 'ignored') { d.ignored.push(line); continue; }

    if (section === 'method') {
      if (/^\d{1,2}$/.test(line)) { numbered = true; newStep = true; continue; }
      const marker = line.match(STEP_NUMBER) ?? line.match(BULLET);
      if (marker) numbered = true;
      addStep(marker ? line.slice(marker[0].length) : line, !!marker || newStep || (!numbered && !/^[a-z]/.test(line)));
      newStep = false;
      continue;
    }

    if (section === 'ingredients') {
      const hasAmount = startsWithAmount(line);
      if (!hasAmount && /:$/.test(line)) d.ignored.push(line);
      else if (!hasAmount && ingredientLines.length > 0 && (gap || /!$/.test(line))) d.unsorted.push(line);
      else if (!hasAmount && ingredientLines.length > 0 && /^[a-z]/.test(line)) {
        ingredientLines[ingredientLines.length - 1] += ` ${line}`;
      } else ingredientLines.push(line);
      continue;
    }

    if (readFacts(d, stripBullet(line))) continue;
    const step = line.match(STEP_NUMBER);
    if (step) addStep(line.slice(step[0].length), true);
    else if (startsWithAmount(line)) ingredientLines.push(line);
    else if (d.title === null) d.title = line;
    else d.unsorted.push(line);
  }

  d.ingredients = checkIngredients(ingredientLines.map((l) => parseIngredientLine(l)), d.servings);
  return d;
}

/** The web address in some text, such as the one a browser prints on a page saved as a PDF. */
export function findPageUrl(text: string): string | null {
  return text.match(/https?:\/\/[^\s<>"]+/)?.[0] ?? null;
}
