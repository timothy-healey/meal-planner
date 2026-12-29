import type { Amount } from '../../meal_plan.types';
import { formatAmount } from '../amount';
import { singular } from '../singular';

export interface AggregatedAmount {
  qty: string;
  note: string | null;
}

/** Scaling a note is meaningless — "to taste" doesn't double. */
export function scaleAmount(a: Amount, factor: number): Amount {
  if (a.kind === 'note') return a;
  return { ...a, value: a.value * factor };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Sum a bucket's amounts into one displayable quantity.
 *
 * Amounts only combine within a compatible unit family. Anything left over
 * joins with " + " — "150 g + 2" for 150g of onion plus 2 onions. That reads
 * oddly, which is the point: it's visibly unresolved rather than silently wrong.
 *
 * Formatting goes through `formatAmount` so derived lines read like every other
 * quantity in the app.
 */
export function aggregateAmounts(amounts: Amount[]): AggregatedAmount {
  let grams = 0;
  let millilitres = 0;
  let counts = 0;
  const customs = new Map<string, { one?: string; many?: string; value: number }>();
  // By lower case, so a note several recipes share is said once.
  const notes = new Map<string, string>();

  for (const a of amounts) {
    if (a.kind === 'note') {
      const text = a.text.trim();
      if (text && !notes.has(text.toLowerCase())) notes.set(text.toLowerCase(), text);
      continue;
    }
    if (a.kind === 'custom') {
      const unit = a.unit.trim();
      const key = unit.toLowerCase().split(/\s+/).map(singular).join(' ');
      const entry = customs.get(key) ?? { value: 0 };
      entry.value += a.value;
      // "lime" and "limes" are one unit. Keep the first spelling of each for the label.
      if (unit.toLowerCase() === key) entry.one ??= unit;
      else entry.many ??= unit;
      customs.set(key, entry);
      continue;
    }
    switch (a.unit) {
      case 'g':    grams += a.value; break;
      case 'kg':   grams += a.value * 1000; break;
      case 'mL':   millilitres += a.value; break;
      case 'L':    millilitres += a.value * 1000; break;
      case 'unit': counts += a.value; break;
    }
  }

  const parts: string[] = [];

  if (grams > 0) {
    parts.push(grams >= 1000
      ? formatAmount({ kind: 'measured', value: round2(grams / 1000), unit: 'kg' })
      : formatAmount({ kind: 'measured', value: round2(grams), unit: 'g' }));
  }
  if (millilitres > 0) {
    parts.push(millilitres >= 1000
      ? formatAmount({ kind: 'measured', value: round2(millilitres / 1000), unit: 'L' })
      : formatAmount({ kind: 'measured', value: round2(millilitres), unit: 'mL' }));
  }
  if (counts > 0) {
    parts.push(formatAmount({ kind: 'measured', value: round2(counts), unit: 'unit' }));
  }
  for (const key of [...customs.keys()].sort()) {
    const c = customs.get(key)!;
    const unit = (c.value > 1 ? c.many ?? c.one : c.one ?? c.many)!;
    parts.push(formatAmount({ kind: 'custom', value: round2(c.value), unit }));
  }

  const joinedNotes = [...notes.values()].join(', ');

  // Nothing summable: the note *is* the quantity.
  if (parts.length === 0) {
    return { qty: joinedNotes, note: null };
  }
  return { qty: parts.join(' + '), note: joinedNotes || null };
}
