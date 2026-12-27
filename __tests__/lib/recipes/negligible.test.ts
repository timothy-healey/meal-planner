import { isNegligible } from '../../../lib/recipes/negligible';
import type { Amount } from '../../../meal_plan.types';

const taste: Amount = { kind: 'note', text: 'to taste' };
const g = (value: number): Amount => ({ kind: 'measured', value, unit: 'g' });

describe('isNegligible', () => {
  it.each([
    'Salt', 'Salt and pepper', 'Sea salt', 'Salt flakes', 'Black pepper', 'Fine sea salt', 'Filtered water',
    'Salt, pepper, onion powder and paprika', 'Paprika and dried mixed herbs', 'Dill or dried herbs',
    'Avocado oil spray', 'Cooking spray', 'Fresh parsley, chopped', 'Ground cumin, paprika and chilli',
    'Cayenne pepper (optional)', 'Fresh herbs (basil, oregano or thyme)', 'Sichuan peppercorns',
  ])('skips %s', (item) => expect(isNegligible({ item, amount: taste })).toBe(true));

  it.each([
    'Salt-reduced soy sauce', 'Garlic salt butter', 'Water or stock', 'Red pepper', 'Oil', 'Olive oil', 'Rice',
    'Butter seasoning', 'Sesame seeds', 'Chicken', 'Chilli', 'Chilli oil', 'Beef', 'Capsicum', 'Protein powder',
    'Mint chocolate', 'Watermelon', 'Steamed rice',
  ])('still counts %s', (item) => expect(isNegligible({ item, amount: taste })).toBe(false));

  it('counts a packet of seasoning but not a spoonful, and never salt or water', () => {
    expect(isNegligible({ item: 'Taco seasoning', amount: g(56) })).toBe(false);
    expect(isNegligible({ item: 'Taco seasoning', amount: g(8) })).toBe(true);
    expect(isNegligible({ item: 'Rock salt', amount: g(125) })).toBe(true);
    expect(isNegligible({ item: 'Water', amount: { kind: 'measured', value: 2, unit: 'L' } })).toBe(true);
  });
});
