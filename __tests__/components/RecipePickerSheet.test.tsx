import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { RecipePickerSheet, type PickableRecipe } from '../../components/RecipePickerSheet';

function rec(id: string, title: string, meal_type: PickableRecipe['meal_type'], servings: number,
  extra: Partial<PickableRecipe> = {}): PickableRecipe {
  return { id, title, meal_type, servings, ingredients: [], completeness: null, image_file: null, ...extra };
}

const RECIPES: PickableRecipe[] = [
  rec('r1', 'Beef Ragu', 'dinner', 4),
  rec('r2', 'Overnight Oats', 'breakfast', 2),
  rec('r3', 'Lentil Soup', 'lunch', 3, { completeness: 'amounts_estimated' }),
];

function renderSheet(props: Partial<React.ComponentProps<typeof RecipePickerSheet>> = {}) {
  return render(
    <RecipePickerSheet
      visible
      recipes={RECIPES}
      alreadyInPlan={[]}
      shared={{}}
      onAdd={jest.fn()}
      onClose={jest.fn()}
      {...props}
    />
  );
}

describe('RecipePickerSheet', () => {
  it('lists recipes grouped by meal type', () => {
    const { getByText } = renderSheet();
    expect(getByText('Beef Ragu')).toBeTruthy();
    expect(getByText('Overnight Oats')).toBeTruthy();
    expect(getByText('DINNER')).toBeTruthy();
  });

  it('shows a flat result list without meal-type headers while searching', () => {
    const { getByLabelText, queryByText, getByText } = renderSheet();
    fireEvent.changeText(getByLabelText('Search recipes or ingredients'), 'ragu');
    expect(getByText('Beef Ragu')).toBeTruthy();
    expect(queryByText('Overnight Oats')).toBeNull();
    expect(queryByText('DINNER')).toBeNull();
  });

  it('toggles rows and counts them in the footer', () => {
    const { getByText, getByLabelText } = renderSheet();
    expect(getByLabelText('Add recipes').props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(getByText('Beef Ragu'));
    expect(getByText('Add 1 recipe')).toBeTruthy();
    fireEvent.press(getByText('Overnight Oats'));
    expect(getByText('Add 2 recipes')).toBeTruthy();
    fireEvent.press(getByText('Overnight Oats'));
    expect(getByText('Add 1 recipe')).toBeTruthy();
  });

  it('adds each pick at its own servings, in tap order', () => {
    const onAdd = jest.fn();
    const { getByText } = renderSheet({ onAdd });
    fireEvent.press(getByText('Overnight Oats'));
    fireEvent.press(getByText('Beef Ragu'));
    fireEvent.press(getByText('Add 2 recipes'));
    expect(onAdd).toHaveBeenCalledWith([
      { recipeId: 'r2', targetServes: 2 },
      { recipeId: 'r1', targetServes: 4 },
    ]);
  });

  it('does nothing from a disabled footer', () => {
    const onAdd = jest.fn();
    const { getByLabelText } = renderSheet({ onAdd });
    fireEvent.press(getByLabelText('Add recipes'));
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('keeps the selection across searching and clearing', () => {
    const onAdd = jest.fn();
    const { getByText, getByLabelText } = renderSheet({ onAdd });
    fireEvent.press(getByText('Beef Ragu'));
    fireEvent.press(getByText('Overnight Oats'));
    fireEvent.changeText(getByLabelText('Search recipes or ingredients'), 'lentil');
    fireEvent.press(getByText('Lentil Soup'));
    expect(getByText('Add 3 recipes')).toBeTruthy();
    fireEvent.press(getByLabelText('Clear search'));
    expect(getByText('Add 3 recipes')).toBeTruthy();
    fireEvent.press(getByText('Add 3 recipes'));
    expect(onAdd).toHaveBeenCalledWith([
      { recipeId: 'r1', targetServes: 4 },
      { recipeId: 'r2', targetServes: 2 },
      { recipeId: 'r3', targetServes: 3 },
    ]);
  });

  it('says when a search matches nothing', () => {
    const { getByText, getByLabelText } = renderSheet();
    fireEvent.changeText(getByLabelText('Search recipes or ingredients'), 'zzz');
    expect(getByText('No recipes match "zzz".')).toBeTruthy();
  });

  describe('filters', () => {
    const ing = (item: string) => [{ item, amount: { value: 1, unit: 'whole' } }] as unknown as PickableRecipe['ingredients'];
    const lib = [
      rec('a', 'Beef Pie', 'dinner', 4, { ingredients: ing('beef mince') }),
      rec('b', 'Chicken Pie', 'dinner', 4, { ingredients: ing('chicken breast') }),
      rec('c', 'Chicken Wrap', 'lunch', 2, { ingredients: ing('chicken breast') }),
    ];

    it('narrows by meal and protein together, keeping the selection', () => {
      const { getByLabelText, getByText, queryByText } = renderSheet({ recipes: lib });
      fireEvent.press(getByText('Beef Pie'));
      fireEvent.press(getByLabelText('Meal: All meals'));
      fireEvent.press(getByLabelText('Dinner'));
      expect(queryByText('Chicken Wrap')).toBeNull();
      fireEvent.press(getByLabelText('Protein: Any protein'));
      fireEvent.press(getByLabelText('Chicken'));
      expect(getByText('Chicken Pie')).toBeTruthy();
      expect(queryByText('Beef Pie')).toBeNull();
      expect(getByText('Add 1 recipe')).toBeTruthy();
    });

    it('filters the shares-items section too', () => {
      const shared = { a: { count: 2, names: ['x', 'y'] }, c: { count: 2, names: ['x', 'y'] } };
      const { getByLabelText, getAllByText, queryByText } = renderSheet({ recipes: lib, shared });
      fireEvent.press(getByLabelText('Meal: All meals'));
      fireEvent.press(getByLabelText('Lunch'));
      expect(getAllByText('Chicken Wrap')).toHaveLength(2);
      expect(queryByText('Beef Pie')).toBeNull();
    });

    it('offers no This week filter, as those cannot be picked', () => {
      const { queryByLabelText } = renderSheet({ recipes: lib, alreadyInPlan: ['a'] });
      expect(queryByLabelText('This week')).toBeNull();
    });

    it('clears the filters on reopen', () => {
      const props = { recipes: lib, alreadyInPlan: [], shared: {}, onAdd: jest.fn(), onClose: jest.fn() };
      const { getByLabelText, rerender } = renderSheet(props);
      fireEvent.press(getByLabelText('Meal: All meals'));
      fireEvent.press(getByLabelText('Lunch'));
      rerender(<RecipePickerSheet visible={false} {...props} />);
      rerender(<RecipePickerSheet visible {...props} />);
      expect(getByLabelText('Meal: All meals')).toBeTruthy();
    });
  });

  it('marks recipes already in the plan and does not toggle them', () => {
    const { getByLabelText, getByText } = renderSheet({ alreadyInPlan: ['r1'] });
    expect(getByText('In plan')).toBeTruthy();
    fireEvent.press(getByLabelText('Beef Ragu, already in plan'));
    expect(getByLabelText('Add recipes')).toBeTruthy();
  });

  it('closes without adding, and forgets the selection on reopen', () => {
    const onClose = jest.fn();
    const onAdd = jest.fn();
    const { getByText, getByLabelText, rerender } = renderSheet({ onClose, onAdd });
    fireEvent.press(getByText('Beef Ragu'));
    fireEvent.press(getByLabelText('Close'));
    expect(onClose).toHaveBeenCalled();
    expect(onAdd).not.toHaveBeenCalled();
    const props = { recipes: RECIPES, alreadyInPlan: [], shared: {}, onAdd, onClose };
    rerender(<RecipePickerSheet visible={false} {...props} />);
    rerender(<RecipePickerSheet visible {...props} />);
    expect(getByLabelText('Add recipes')).toBeTruthy();
  });

  it('shows the completeness label after the serves', () => {
    const { getByText } = renderSheet();
    expect(getByText('Serves 3 · Amounts estimated')).toBeTruthy();
    expect(getByText('Serves 4')).toBeTruthy();
  });

  it('shows an empty state when the library is empty', () => {
    const { getByText } = renderSheet({ recipes: [] });
    expect(getByText(/No recipes yet/i)).toBeTruthy();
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

    it('lists at most 5 recipes with 2+ shared, highest first, ties by title', () => {
      const { getByText, getAllByText } = renderSheet({ recipes: many, shared });
      expect(getByText('SHARES ITEMS WITH YOUR PLAN')).toBeTruthy();
      // Delta(4), Alpha(3), then ties Bravo, Charlie, Echo; Foxtrot cut.
      expect(getAllByText('Delta')).toHaveLength(2);
      expect(getAllByText('Alpha')).toHaveLength(2);
      expect(getAllByText('Echo')).toHaveLength(2);
      expect(getAllByText('Foxtrot')).toHaveLength(1);
      expect(getAllByText('Golf')).toHaveLength(1);
    });

    it('shows count and first three names on a row', () => {
      const { getAllByText } = renderSheet({ recipes: many, shared });
      expect(getAllByText('Serves 2 · Shares 3 · spinach, cottage cheese, egg').length).toBeGreaterThan(0);
    });

    it('shows a bare count elsewhere when only 1 is shared', () => {
      const { getByText } = renderSheet({ recipes: many, shared });
      expect(getByText('Serves 2 · Shares 1')).toBeTruthy();
    });

    it('omits the section when shared is empty', () => {
      const { queryByText } = renderSheet({ recipes: many, shared: {} });
      expect(queryByText('SHARES ITEMS WITH YOUR PLAN')).toBeNull();
    });

    it('hides the section while searching', () => {
      const { getByLabelText, queryByText } = renderSheet({ recipes: many, shared });
      fireEvent.changeText(getByLabelText('Search recipes or ingredients'), 'alpha');
      expect(queryByText('SHARES ITEMS WITH YOUR PLAN')).toBeNull();
    });

    it('selecting a recipe does not change the counts', () => {
      const { getAllByText, getByText } = renderSheet({ recipes: many, shared });
      fireEvent.press(getAllByText('Alpha')[0]);
      expect(getByText('Add 1 recipe')).toBeTruthy();
      expect(getAllByText('Serves 2 · Shares 3 · spinach, cottage cheese, egg')).toHaveLength(2);
    });
  });
});
