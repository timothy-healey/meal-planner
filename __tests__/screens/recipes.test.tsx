import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { router } from 'expo-router';

const recipe = (id: string, title: string, meal_type: string, ...items: string[]) => ({
  id, title, meal_type, servings: 2, calories_per_serve: 500, protein_per_serve_g: 40,
  cook_method: 'pan', prep_minutes: 5, cook_minutes: 10, method_steps: [], is_favourite: false, notes: null,
  source_url: null, creator: null, completeness: null, image_file: null, image_source: null,
  ingredients: items.map((item) => ({ item, amount: { kind: 'note', text: 'some' } })),
});

const mockState = {
  recipes: [
    recipe('curry', 'Green curry', 'dinner', 'Chicken thigh', 'Spinach'),
    recipe('stew', 'Winter stew', 'dinner', 'Beef chuck'),
    recipe('wrap', 'Lunch wrap', 'lunch', 'Chicken breast'),
    recipe('oats', 'Overnight oats', 'breakfast', 'Rolled oats'),
  ],
  inPlan: new Set<string>(),
};

jest.mock('../../hooks/useRecipes', () => ({ useRecipes: () => ({ recipes: mockState.recipes, loading: false }) }));
jest.mock('../../hooks/useProductMap', () => ({ useProductMap: () => null }));
jest.mock('../../hooks/usePlan', () => ({ usePlan: () => ({ plan: null, loading: false }) }));
jest.mock('../../hooks/useInPlanRecipes', () => ({ useInPlanRecipes: () => mockState.inPlan }));
jest.mock('../../hooks/useImportRecipes', () => ({
  useImportRecipes: () => ({ importRecipes: jest.fn(), status: { type: 'idle' } }),
}));
jest.mock('../../lib/recipes/images', () => ({ recipeImageUri: () => null }));
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('../../__mocks__/react-native-reanimated.js'),
  FadeIn: { duration: () => ({ delay: () => undefined }) },
}));

import RecipesScreen from '../../app/(tabs)/recipes';

const TITLES = ['Green curry', 'Winter stew', 'Lunch wrap', 'Overnight oats'];
function open() {
  const screen = render(<RecipesScreen />);
  return {
    ...screen,
    titles: () => TITLES.filter((t) => screen.queryByText(t)),
    tap: (label: string) => fireEvent.press(screen.getByLabelText(label)),
    pick: (menu: 'Meal' | 'Protein', label: string) => {
      fireEvent.press(screen.getByLabelText(new RegExp(`^${menu}: `)));
      fireEvent.press(screen.getByLabelText(label));
    },
    search: (q: string) => fireEvent.changeText(screen.getByLabelText('Search recipes or ingredients'), q),
  };
}

describe('RecipesScreen filters', () => {
  beforeEach(() => { mockState.inPlan = new Set(['curry', 'wrap']); });

  it('shows everything to begin with', () => expect(open().titles()).toEqual(TITLES));

  it('filters by meal type, and All meals turns it off', () => {
    const s = open();
    s.pick('Meal', 'Dinner');
    expect(s.titles()).toEqual(['Green curry', 'Winter stew']);
    expect(s.getByLabelText('Meal: Dinner')).toBeTruthy();
    s.pick('Meal', 'All meals');
    expect(s.titles()).toEqual(TITLES);
  });

  it('filters by protein, offering only proteins in the library', () => {
    const s = open();
    s.pick('Protein', 'Chicken');
    expect(s.titles()).toEqual(['Green curry', 'Lunch wrap']);
    fireEvent.press(s.getByLabelText('Protein: Chicken'));
    expect(s.getByLabelText('Beef')).toBeTruthy();
    expect(s.queryByLabelText('Lamb')).toBeNull();
  });

  it('combines this week, meal, protein and search', () => {
    const s = open();
    s.tap('This week');
    expect(s.titles()).toEqual(['Green curry', 'Lunch wrap']);
    s.pick('Protein', 'Chicken');
    s.pick('Meal', 'Dinner');
    expect(s.titles()).toEqual(['Green curry']);
    s.search('stew');
    expect(s.titles()).toEqual([]);
    expect(s.getByText('No recipes match "stew" with these filters.')).toBeTruthy();
  });

  it('searches ingredients as well as titles', () => {
    const s = open();
    s.search('spinach');
    expect(s.titles()).toEqual(['Green curry']);
  });

  it('clears every filter at once when nothing matches', () => {
    const s = open();
    s.pick('Meal', 'Breakfast');
    s.pick('Protein', 'Beef');
    expect(s.getByText('No recipes match these filters.')).toBeTruthy();
    s.tap('Clear filters');
    expect(s.titles()).toEqual(TITLES);
  });

  it('hides This week, and stops filtering by it, when nothing is planned', () => {
    const s = open();
    s.tap('This week');
    mockState.inPlan = new Set();
    s.rerender(<RecipesScreen />);
    expect(s.queryByLabelText('This week')).toBeNull();
    expect(s.titles()).toEqual(TITLES);
  });
});

describe('RecipesScreen adding', () => {
  it('offers each way to add a recipe', () => {
    const push = jest.spyOn(router, 'push');
    const s = render(<RecipesScreen />);
    fireEvent.press(s.getByLabelText('Add recipe'));
    fireEvent.press(s.getByLabelText('Paste a link or text'));
    expect(push).toHaveBeenLastCalledWith('/new-recipe');
    fireEvent.press(s.getByLabelText('Add recipe'));
    fireEvent.press(s.getByLabelText('Type it in'));
    expect(push).toHaveBeenLastCalledWith('/new-recipe?mode=type');
    fireEvent.press(s.getByLabelText('Add recipe'));
    expect(s.getByLabelText('Import a file')).toBeTruthy();
  });
});
