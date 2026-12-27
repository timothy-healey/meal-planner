import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { RecipeBrowseList, type BrowsableRecipe } from '../../components/RecipeBrowseList';

const ing = (item: string) => [{ item, amount: { value: 1, unit: 'whole' } }] as unknown as BrowsableRecipe['ingredients'];
function rec(id: string, title: string, meal_type: BrowsableRecipe['meal_type'], servings: number,
  extra: Partial<BrowsableRecipe> = {}): BrowsableRecipe {
  return {
    id, title, meal_type, servings, ingredients: [], completeness: null, image_file: null,
    macros: { cal: 500, protein_g: 30, carbs_g: null, fat_g: null }, ...extra,
  };
}

const RECIPES = [
  rec('r1', 'Beef Ragu', 'dinner', 4, { ingredients: ing('beef mince') }),
  rec('r2', 'Overnight Oats', 'breakfast', 2),
  rec('r3', 'Chicken Soup', 'lunch', 3, { ingredients: ing('chicken breast'), completeness: 'amounts_estimated' }),
];

type Props = React.ComponentProps<typeof RecipeBrowseList>;
const props = (over: Partial<Props> = {}): Props => ({
  recipes: RECIPES, inPlan: new Set(), shared: {},
  onOpen: jest.fn(), onAdd: jest.fn(), onRemove: jest.fn(), ...over,
});

describe('RecipeBrowseList', () => {
  it('opens a recipe from its row, without adding it', () => {
    const p = props();
    const { getByLabelText } = render(<RecipeBrowseList {...p} />);
    fireEvent.press(getByLabelText('Open Beef Ragu'));
    expect(p.onOpen).toHaveBeenCalledWith('r1');
    expect(p.onAdd).not.toHaveBeenCalled();
  });

  it('adds from the row, without opening it', () => {
    const p = props();
    const { getByLabelText } = render(<RecipeBrowseList {...p} />);
    fireEvent.press(getByLabelText('Add Beef Ragu to plan'));
    expect(p.onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', servings: 4 }));
    expect(p.onOpen).not.toHaveBeenCalled();
  });

  it('takes a planned recipe back out, and can still open it', () => {
    const p = props({ inPlan: new Set(['r1']) });
    const { getByLabelText } = render(<RecipeBrowseList {...p} />);
    fireEvent.press(getByLabelText('Remove Beef Ragu from plan'));
    expect(p.onRemove).toHaveBeenCalledWith('r1');
    fireEvent.press(getByLabelText('Open Beef Ragu'));
    expect(p.onOpen).toHaveBeenCalledWith('r1');
  });

  it('shows macros, serves and the completeness label', () => {
    const { getAllByText, getByText } = render(<RecipeBrowseList {...props()} />);
    expect(getAllByText('500 cal · 30g protein')).toHaveLength(3);
    expect(getByText('Serves 3 · Amounts estimated')).toBeTruthy();
  });

  it('groups by meal, and drops the headings while searching', () => {
    const { getByText, getByLabelText, queryByText } = render(<RecipeBrowseList {...props()} />);
    expect(getByText('DINNER')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Search recipes or ingredients'), 'ragu');
    expect(getByText('Beef Ragu')).toBeTruthy();
    expect(queryByText('Overnight Oats')).toBeNull();
    expect(queryByText('DINNER')).toBeNull();
  });

  it('keeps the filters when a recipe is added', () => {
    const p = props();
    const { getByLabelText, queryByText, rerender } = render(<RecipeBrowseList {...p} />);
    fireEvent.press(getByLabelText('Meal: All meals'));
    fireEvent.press(getByLabelText('Dinner'));
    rerender(<RecipeBrowseList {...p} inPlan={new Set(['r1'])} />);
    expect(getByLabelText('Meal: Dinner')).toBeTruthy();
    expect(queryByText('Chicken Soup')).toBeNull();
  });

  it('says when nothing matches', () => {
    const { getByText, getByLabelText } = render(<RecipeBrowseList {...props()} />);
    fireEvent.changeText(getByLabelText('Search recipes or ingredients'), 'zzz');
    expect(getByText('No recipes match "zzz".')).toBeTruthy();
  });

  describe('shares-items hint', () => {
    const many = [
      rec('a', 'Alpha', 'dinner', 2), rec('b', 'Bravo', 'lunch', 2), rec('c', 'Charlie', 'lunch', 2),
      rec('d', 'Delta', 'dinner', 2), rec('e', 'Echo', 'dinner', 2), rec('f', 'Foxtrot', 'dinner', 2),
      rec('g', 'Golf', 'dinner', 2),
    ];
    const shared = {
      a: { count: 3, names: ['spinach', 'cottage cheese', 'egg', 'rice'] },
      b: { count: 2, names: ['egg', 'rice'] },
      c: { count: 2, names: ['egg', 'oats'] },
      d: { count: 4, names: ['a', 'b', 'c', 'd'] },
      e: { count: 2, names: ['x', 'y'] },
      f: { count: 2, names: ['p', 'q'] },
      g: { count: 1, names: ['kale'] },
    };

    it('suggests at most 5 recipes with 2+ shared, highest first', () => {
      const { getByText, getAllByText } = render(<RecipeBrowseList {...props({ recipes: many, shared })} />);
      expect(getByText('SHARES ITEMS WITH YOUR PLAN')).toBeTruthy();
      for (const t of ['Delta', 'Alpha', 'Bravo', 'Charlie', 'Echo']) expect(getAllByText(t)).toHaveLength(2);
      for (const t of ['Foxtrot', 'Golf']) expect(getAllByText(t)).toHaveLength(1);
      expect(getAllByText('Serves 2 · Shares 3 · spinach, cottage cheese, egg')).toHaveLength(2);
      expect(getByText('Serves 2 · Shares 1')).toBeTruthy();
    });

    it('does not move the list when an add changes what is shared', () => {
      const p = props({ recipes: many, shared: {} });
      const { queryByText, rerender } = render(<RecipeBrowseList {...p} />);
      rerender(<RecipeBrowseList {...p} shared={shared} inPlan={new Set(['g'])} />);
      expect(queryByText('SHARES ITEMS WITH YOUR PLAN')).toBeNull();
    });

    it('keeps a suggestion in place once added', () => {
      const p = props({ recipes: many, shared });
      const { getAllByText, rerender } = render(<RecipeBrowseList {...p} />);
      rerender(<RecipeBrowseList {...p} inPlan={new Set(['d'])} />);
      expect(getAllByText('Delta')).toHaveLength(2);
    });
  });
});
