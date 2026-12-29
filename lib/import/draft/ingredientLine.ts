import type { Amount } from '../../../meal_plan.types';
import { parseAmountString } from '../../amount';
import { isNegligible } from '../../recipes/negligible';
import type { DraftIngredient } from './types';

const FRACTIONS: Record<string, string> = {
  '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8',
};

/** Spellings of the units parseAmountString knows. */
const UNITS: Record<string, string> = {
  g: 'g', gram: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', litre: 'l', litres: 'l',
  oz: 'oz', ounce: 'oz', ounces: 'oz', lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  cup: 'cup', cups: 'cup', tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
};

/** Units as text recognition tends to misread them. */
const MISREAD_UNITS: Record<string, string> = {
  ib: 'lb', ibs: 'lb', '1b': 'lb', tosp: 'tbsp', tbsb: 'tbsp', thsp: 'tbsp', tbep: 'tbsp', isp: 'tsp', tsb: 'tsp',
};

const COUNTED = /^(slices?|cloves?|cans?|tins?|bunch(?:es)?|sticks?|pieces?|sprigs?|rashers?|fillets?|packets?|heads?|stalks?|handfuls?|pinch(?:es)?|scoops?|packs?|bags?|jars?)\b/i;
const NUMBER = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?`;
const LEADING = new RegExp(String.raw`^(${NUMBER})(?:\s*[-–]\s*(${NUMBER}))?\s*(.*)$`);
const PACK = new RegExp(String.raw`^(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(ounces?|oz|kg|g|ml|l)\b\.?\s*(.*)$`, 'i');
/** A pack with its size: "2 (15-ounce) cans", "3 15-ounce cans", "1 (400 g) tin". */
const SIZED = /^(\d+\/\d+|\d+)\s+(?:\((\d+(?:\.\d+)?)[\s-]*(ounces?|oz|kg|g|ml|l)\)|(\d+(?:\.\d+)?)[\s-]*(ounces?|oz|kg|g|ml|l)\.?(?=\s+(?:cans?|tins?|packets?|packages?|packs?|jars?|bags?)\b))\s*(.*)$/i;
const toNumber = (s: string) => { const [n, d = 1] = s.split('/').map(Number); return n / d; };
const CONTAINER = /^(?:tins?|cans?|packets?|packages?|packs?|jars?|bags?)\s+(?:of\s+)?/i;
const CUPS_IN_A_QUART = 4;
const LOOSE = /^((?:an?\s+)?(?:small\s+|large\s+|good\s+|big\s+|generous\s+)?(?:pinch|handful|splash|dash|drizzle|sprinkle|sprinkling|squeeze|couple|knob))\s+(?:of\s+)?(.+)$/i;
const TRAILING = /^(.+?),?\s+((?:to|for)\s+(?:taste|serve|serving|garnish|finish|drizzle))$/i;
const PART = new RegExp(String.raw`^(zest|juice|rind)\s+of\s+(${NUMBER})\s+(.+)$`, 'i');

export const stripBullet = (line: string) => line.trim().replace(/^[•·●▪*–-]\s*/, '');

const tidyFractions = (line: string) =>
  line.replace(/(\d)\s*(?=[½¼¾⅓⅔⅛])/g, '$1 ').replace(/[½¼¾⅓⅔⅛]/g, (f) => FRACTIONS[f]);

const UNIT_WORD = String.raw`(?:${Object.keys(UNITS).join('|')}|quarts?)`;
const RANGE = String.raw`(?:${NUMBER})(?:\s*[-–]\s*(?:${NUMBER}))?`;
/** The same amount again in other units: the "/ 1 lb" of "500g / 1 lb". */
const SECOND_UNIT = new RegExp(String.raw`^(${RANGE}\s*${UNIT_WORD})\s*\/\s*(?:${RANGE}\s*)?${UNIT_WORD}\b\.?`, 'i');
const PACKED = new RegExp(String.raw`^(${RANGE}\s+)(?:(?:lightly|tightly|firmly|loosely)\s+)?(?:packed|heaped|heaping|level)\s+(?=${UNIT_WORD}\b)`, 'i');

/** Drops pointers to the recipe's notes, and the stray brackets some recipe plugins put around the preparation. */
const tidyNotes = (line: string) =>
  line
    .replace(/\((?:[^()$]*,\s*)?\$[\d.]+\)/g, '') // what it cost
    .replace(/\(\s*(?:see\s+)?notes?\b[\s\d&,]*\)/gi, '')
    .replace(/,?\s*(?:see\s+)?\bnotes?\s+\d[\s\d&]*(?=\))/gi, '')
    .replace(/\(\s*\(([^()]*)\)\s*\)/g, '($1)')
    .replace(/\(\s*\)/g, '')
    .replace(/\s*\(\s*,\s*((?:[^()]|\([^()]*\))*)\)/g, ', $1')
    .replace(/\s+([,)])/g, '$1');

const tidyLine = (line: string) =>
  tidyNotes(tidyFractions(stripBullet(line)))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(\S+(?: \d+\/\d+)? ?(?:cups?|tbsp|tsp))\+(?=\s+[a-z])/i, '$1')
    .replace(/^(\S+ ?(?:cups?|tbsp|tsp))\s*\+\s*(?=\d)/i, '$1 plus ')
    .replace(SECOND_UNIT, '$1')
    .replace(PACKED, '$1');

/** Whether a line opens with an amount, exact ("2 tbsp") or loose ("a pinch of"). */
export function startsWithAmount(line: string): boolean {
  const s = tidyFractions(stripBullet(line));
  return LEADING.test(s) || LOOSE.test(s) || PART.test(s);
}

/** What the app takes a tablespoon to hold. Australian recipes mean 20 mL. */
const TABLESPOON_ML = 15;

/** Splits "2 tbsp olive oil" into an amount and a name, and says when a person should check it. */
export function parseIngredientLine(line: string, tablespoonMl = TABLESPOON_ML): DraftIngredient {
  const text = tidyLine(line);
  const done = (item: string, amount: Amount, check?: string): DraftIngredient =>
    ({ item: item.trim(), amount, source: line, ...(check ? { check } : {}) });

  const pack = text.match(PACK);
  const sized = text.match(SIZED);
  if (pack || sized) {
    const [count, size, unit, name] = pack
      ? pack.slice(1)
      : [sized![1], sized![2] ?? sized![4], sized![3] ?? sized![5], sized![6]];
    const each = parseAmountString(`${size} ${UNITS[unit.toLowerCase()]}`);
    const amount = each.kind === 'note' ? each : { ...each, value: Math.round(each.value * toNumber(count) * 100) / 100 };
    return done(name.replace(CONTAINER, ''), amount);
  }

  const part = text.match(PART);
  if (part) return done(`${part[3]} ${part[1].toLowerCase()}`, parseAmountString(part[2]));

  const leading = text.match(LEADING);
  if (leading) {
    const [, value, upper] = leading;
    let rest = leading[3];
    let check = upper ? `Recipe says ${value}-${upper}` : undefined;
    let amountText = value;
    let times = 1;

    const word = rest.match(/^([a-z0-9]+)\.?(?=\s|$)/i);
    const key = word?.[1].toLowerCase() ?? '';
    const counted = rest.match(COUNTED);
    if (word && (UNITS[key] || MISREAD_UNITS[key])) {
      amountText += ` ${UNITS[key] ?? MISREAD_UNITS[key]}`;
      if (!UNITS[key]) check = 'Unit was hard to read';
      rest = rest.slice(word[0].length).trim().replace(CONTAINER, '');
    } else if (/^quarts?$/.test(key)) {
      amountText += ' cup';
      times = CUPS_IN_A_QUART;
      rest = rest.slice(word![0].length);
    } else if (counted) {
      amountText += ` ${counted[1].toLowerCase()}`;
      rest = rest.slice(counted[0].length);
    }
    rest = rest.trim().replace(/^\([^)]*\)\s*/, '').replace(/^of\s+/i, '');
    if (/\b(?:and|plus)\s+\d/i.test(rest)) check = 'May be two ingredients';
    const amount = parseAmountString(amountText);
    if (amount.kind !== 'note') amount.value *= times;
    if (amountText.endsWith(' tbsp') && amount.kind === 'measured') {
      amount.value = (amount.value / TABLESPOON_ML) * tablespoonMl;
    }
    return done(rest, amount, check);
  }

  const loose = text.match(LOOSE);
  if (loose) return done(loose[2], { kind: 'note', text: loose[1] });

  const trailing = text.match(TRAILING);
  if (trailing) return done(trailing[1], { kind: 'note', text: trailing[2] });

  const amount: Amount = { kind: 'note', text: '' };
  return done(text, amount, isNegligible({ item: text, amount }) ? undefined : 'No amount given');
}

/** An amount typed on its own, such as "½ cup". Words it can't place stay part of the amount. */
export function parseAmount(text: string): Amount {
  const read = parseIngredientLine(`${text.trim()} x`);
  return read.item === 'x' && read.amount.kind !== 'note' ? read.amount : parseAmountString(tidyFractions(text.trim()));
}
