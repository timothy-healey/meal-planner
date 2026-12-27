import type { Ingredient } from '../../meal_plan.types';

/** Nothing to count at any amount. */
const ZERO = /\b(salt|water)\b/g;

/** Too little to matter by the pinch or spoon. `pepper` alone is the spice; "red pepper" is a vegetable. */
const SEASONING = new RegExp(`\\b(${[
  'red pepper flakes', '(?:black|white|cayenne) pepper', 'pepper', '(?:sichuan )?peppercorns?',
  '(?:garlic|onion|chilli|chili|curry|five spice|mustard) powder', '(?:chilli|chili) flakes',
  '(?:olive |avocado |canola |coconut )?(?:oil|cooking) spray',
  'seasoning', 'spices?', 'herbs?', 'parsley', 'coriander', 'cilantro', 'basil', 'mint', 'dill', 'oregano',
  'thyme', 'rosemary', 'sage', 'chives?', 'bay (?:leaf|leaves)', 'paprika', 'cumin', 'turmeric', 'cinnamon',
  'nutmeg', 'cardamom', 'cayenne', 'ground ginger',
].join('|')})\\b`, 'g');

/** Words that describe one of the above without adding anything to it. */
const FILLER = new RegExp(`\\b(${[
  'and', 'or', 'of', 'to taste', 'optional', 'fresh', 'freshly', 'dried', 'dry', 'ground', 'cracked', 'chopped',
  'finely', 'roughly', 'torn', 'leaves', 'mixed', 'smoked', 'sweet', 'hot', 'sea', 'table', 'rock', 'kosher',
  'pickling', 'coarse', 'fine', 'flaky', 'flakes', 'cold', 'warm', 'boiling', 'ice', 'iced', 'filtered', 'sparkling',
  'italian', 'mexican', 'moroccan', 'cajun', 'taco', 'beef', 'chicken', 'steak', 'chilli', 'chili',
].join('|')})\\b`, 'g');

/** About a heaped tablespoon. A whole packet of taco seasoning is worth counting. */
const MAX_SEASONING = 20;

/**
 * Whether leaving this ingredient's nutrition blank makes no real difference to the total. Every
 * word has to be accounted for, so "salt-reduced soy sauce" and "water or stock" still count.
 */
export function isNegligible({ item, amount }: Pick<Ingredient, 'item' | 'amount'>): boolean {
  const name = item.toLowerCase();
  const left = (s: string) => s.replace(FILLER, '').replace(/[^a-z]/g, '');
  const afterZero = name.replace(ZERO, '');
  if (afterZero !== name && !left(afterZero)) return true;

  const afterSeasoning = afterZero.replace(SEASONING, '');
  if (afterSeasoning === afterZero || left(afterSeasoning)) return false;
  if (amount.kind !== 'measured' || amount.unit === 'unit') return true;
  const grams = amount.unit === 'kg' || amount.unit === 'L' ? amount.value * 1000 : amount.value;
  return grams <= MAX_SEASONING;
}
