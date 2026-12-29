import type { NutritionEstimate } from './estimate';

const MOST_NAMED = 3;

function list(items: string[]): string {
  const more = items.length - MOST_NAMED;
  return more > 0 ? `${items.slice(0, MOST_NAMED).join(', ')} and ${more} more` : items.join(', ');
}

/** What a person should know about an estimate, or null when there was nothing to estimate from. */
export function estimateNote({ perServe, unknown, leftOut }: NutritionEstimate): string | null {
  if (perServe) {
    return `Estimated from the ingredients.${leftOut.length > 0 ? ` Not counted: ${list(leftOut)}.` : ''}`;
  }
  return unknown.length > 0 ? `Can't estimate calories. Couldn't count: ${list(unknown)}.` : null;
}
