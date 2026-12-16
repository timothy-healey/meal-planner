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
    expect(getByText('No recipes match "zzz"')).toBeTruthy();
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
    const props = { recipes: RECIPES, alreadyInPlan: [], onAdd, onClose };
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
});
