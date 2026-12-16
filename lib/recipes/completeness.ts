import type { RecipeCompleteness } from '../../types/db';

/** Short caveat for a recipe card, or null when the recipe needs none. */
export function completenessLabel(c: RecipeCompleteness | null): string | null {
  switch (c) {
    case 'method_filled': return 'Method written by Claude';
    case 'amounts_missing': return 'Amounts missing';
    case 'amounts_estimated': return 'Amounts estimated';
    case 'incomplete': return 'Incomplete recipe';
    default: return null;
  }
}
