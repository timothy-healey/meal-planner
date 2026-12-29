import { FOODS } from './foods';
import type { FoundFood } from './types';

const LIGHT = /\b(?:light|lite|low[- ]fat|reduced[- ]fat|fat[- ]free|non[- ]?fat|extra[- ]lean|lean|low[- ]carb|high[- ]protein|[0-5]% fat|skyr)\b/g;
const COOKED = /\b(?:cooked|leftover|steamed)\b/;
const CANNED = /\b(?:canned|tinned)\b/;
const IRREGULAR: Record<string, string> = { leaves: 'leaf', halves: 'half', loaves: 'loaf' };

const singular = (w: string) =>
  IRREGULAR[w]
  ?? (/(?:ss|us|is)$/.test(w) ? w
    : w.replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/s$/, ''));

const words = (s: string) => s.replace(/[^a-z%0-9]+/g, ' ').trim().split(' ').map(singular).join(' ');

const NAMES = new Map<string, FoundFood>();
for (const food of FOODS) for (const n of food.names) NAMES.set(words(n), { ...food, name: food.names[0] });

/** The known food whose name ends last in `text`, longest first: "garlic powder" is a powder, not garlic. */
function lastName(text: string): FoundFood | null {
  const w = text.split(' ');
  for (let end = w.length; end > 0; end--) {
    for (let start = 0; start < end; start++) {
      const food = NAMES.get(w.slice(start, end).join(' '));
      if (food) return food;
    }
  }
  return null;
}

/** The generic food an ingredient is, or null when none of its words name one. */
export function findFood(item: string): FoundFood | null {
  const all = item.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\byogh?urt/g, 'yoghurt');
  const light = LIGHT.test(all);
  LIGHT.lastIndex = 0;
  const plain = all.replace(LIGHT, ' ');
  // The food comes first: "chicken breast, in olive oil", "stock (or water)".
  const head = plain.replace(/\([^)]*\)/g, ' ').split(/,| in (?!adobo)| with | for /)[0];
  const options = head.split(/ or |\//);
  const shared = options.length > 1 && sharedName(options[0], head);
  for (const part of [...options, head, plain]) {
    const food = shared || lastName(words(part));
    if (!food) continue;
    const variant = (light && variantOf('light', food)) || (COOKED.test(all) && variantOf('cooked', food))
      || (CANNED.test(all) && variantOf('canned', food));
    return variant || food;
  }
  return null;
}

/** "Almond or cashew milk" is almond milk: the first choice borrows the last word when that names a food. */
function sharedName(first: string, head: string): FoundFood | undefined {
  const last = words(head).split(' ').pop();
  const w = [...words(first).split(' '), last];
  return w.slice(0, -1).map((_, i) => NAMES.get(w.slice(i).join(' '))).find(Boolean);
}

function variantOf(kind: string, food: FoundFood): FoundFood | undefined {
  return food.names.map((n) => NAMES.get(words(`${kind} ${n}`))).find(Boolean);
}
