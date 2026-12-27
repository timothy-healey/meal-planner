import type { Ingredient } from '../../meal_plan.types';

export const PROTEINS = ['Chicken', 'Beef', 'Turkey', 'Pork', 'Lamb', 'Seafood', 'Meat-free'] as const;
export type Protein = (typeof PROTEINS)[number];

/** Named after an animal without being its meat: beef stock, fish sauce, oyster mushroom, beef tomato. */
const FLAVOURING = /\b(stock|broth|gravy|sauce|seasoning|powder|salt|cubes?|bouillon|paste|mushrooms?|tomato(es)?|cauliflower|cabbage)\b/i;

const NAMED: [Protein, RegExp][] = [
  ['Chicken', /\bchicken\b/i],
  ['Beef', /\b(beef|veal|brisket|sirloin|rump|scotch fillet)\b/i],
  ['Turkey', /\bturkey\b/i],
  ['Pork', /\bpork\b/i],
  ['Lamb', /\blamb\b/i],
  ['Seafood', /\b(fish|salmon|tuna|cod|barramundi|snapper|trout|sardines?|mackerel|anchov(y|ies)|prawns?|shrimps?|crab|lobster|squid|calamari|octopus|mussels?|scallops?|oysters?|seafood)\b/i],
];

/** Usually this animal, unless the name says otherwise: chicken sausage, turkey bacon, lamb mince. */
const ASSUMED: [Protein, RegExp][] = [
  ['Pork', /\b(bacon|ham|chorizo|salami|sausages?|prosciutto|pancetta|pepperoni)\b/i],
  ['Beef', /\b(mince|steaks?)\b/i],
];

/**
 * The proteins a recipe contains, worked out from its ingredient names. A recipe can have several
 * (beef and bacon). One with none is Meat-free, which is not a promise that it's vegetarian.
 */
export function recipeProteins(ingredients: Pick<Ingredient, 'item' | 'item_name'>[]): Protein[] {
  const found = new Set<Protein>();
  for (const ing of ingredients) {
    const name = ing.item_name?.trim() || ing.item;
    if (FLAVOURING.test(name)) continue;
    const named = NAMED.filter(([, re]) => re.test(name));
    for (const [protein] of named.length > 0 ? named : ASSUMED.filter(([, re]) => re.test(name))) {
      found.add(protein);
    }
  }
  return found.size > 0 ? PROTEINS.filter((p) => found.has(p)) : ['Meat-free'];
}
