import type { Amount } from '../../meal_plan.types';
import type { Food } from './types';

const SIZES: Record<string, number> = { small: 0.7, medium: 1, large: 1.3 };
/** A tin of beans weighs about this with its liquid, which gets poured away. */
const TIN = 415;
const TIN_SPREAD = 30;

/** Pieces of a whole: "8 lettuce leaves" isn't eight lettuces. */
const PIECE = /\b(lea(?:f|ves)|wedges?|slices?|stalks?|sticks?)\b/i;
const PIECE_SHARE = 1 / 6;

/** What an amount of a food weighs, or null when it can't be told. `item` is the ingredient's own words, for its size. */
export function toGrams(amount: Amount, food: Food, item = ''): number | null {
  if (amount.kind === 'note') return null;
  const { value } = amount;
  const each = food.each ?? {};
  if (amount.kind === 'measured') {
    if (amount.unit === 'g') return drained(value, each.can);
    if (amount.unit === 'kg') return value * 1000;
    if (amount.unit === 'unit') {
      const one = oneOf(each, item.toLowerCase());
      return one === null ? null : value * one;
    }
    const ml = amount.unit === 'L' ? value * 1000 : value;
    return food.gramsPerMl ? ml * food.gramsPerMl : null;
  }
  const unit = amount.unit.toLowerCase().trim();
  for (const u of [unit, unit.replace(/s$/, ''), unit.replace(/es$/, '')]) {
    if (each[u]) return value * each[u];
    if (SIZES[u] && each.whole) return value * each.whole * SIZES[u];
  }
  return null;
}

function oneOf(each: Record<string, number>, item: string): number | null {
  const whole = each.unit ?? each.whole;
  const piece = item.match(PIECE)?.[1].replace('leaves', 'leaf').replace(/s$/, '');
  if (piece) return each[piece] ?? (whole ? whole * PIECE_SHARE : null);
  if (!whole) return null;
  const size = item.match(/^(small|large)\b/)?.[1];
  return size ? each[size] ?? whole * SIZES[size] : whole;
}

function drained(grams: number, can: number | undefined): number {
  if (!can || can > 300) return grams;
  const tins = Math.round(grams / TIN);
  return tins > 0 && Math.abs(grams / tins - TIN) <= TIN_SPREAD ? tins * can : grams;
}
