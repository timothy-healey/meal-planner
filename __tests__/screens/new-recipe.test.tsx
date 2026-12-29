import React from 'react';
import { Alert, Keyboard } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { fetch } from 'expo/fetch';
import { upsertRecipes } from '../../lib/import/upsertRecipes';
import { fetchRecipeImages } from '../../lib/recipes/images';

const mockParams: { mode?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn().mockResolvedValue('Copied text') }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../../lib/import/upsertRecipes', () => ({ upsertRecipes: jest.fn() }));
jest.mock('../../lib/recipes/images', () => ({ fetchRecipeImages: jest.fn() }));
const mockBump = jest.fn();
jest.mock('../../providers/DatabaseProvider', () => ({
  useDb: () => ({}), usePlanVersion: () => ({ bumpPlanVersion: mockBump }),
}));

import NewRecipeScreen from '../../app/new-recipe';

const CAPTION = 'Pesto pasta\nWith basil\nServes 2\nIngredients\n125g chicken\nBread rolls\nMethod\n1. Cook it';

beforeEach(() => {
  jest.clearAllMocks();
  delete mockParams.mode;
  (upsertRecipes as jest.Mock).mockResolvedValue({ added: ['x'], updated: [] });
  (fetchRecipeImages as jest.Mock).mockResolvedValue({ saved: 1, failed: 0 });
});

async function check(text = CAPTION) {
  const s = render(<NewRecipeScreen />);
  fireEvent.changeText(s.getByLabelText('Recipe link or text'), text);
  await act(async () => { fireEvent.press(s.getByLabelText('Find the recipe')); });
  return s;
}
const savedRow = () => (upsertRecipes as jest.Mock).mock.calls[0][1][0];

describe('NewRecipeScreen', () => {
  it('reads pasted text, takes the fixes, and saves', async () => {
    const s = await check();
    expect(s.getByText('2 things to check')).toBeTruthy();
    expect(s.getByText('Choose a meal to save this recipe.')).toBeTruthy();

    fireEvent.press(s.getByLabelText('Ignore: With basil'));
    fireEvent.press(s.getByLabelText('Bread rolls looks right'));
    expect(s.getByText('Nothing left to check')).toBeTruthy();
    fireEvent.press(s.getByLabelText('Lunch'));
    await act(async () => { fireEvent.press(s.getByLabelText('Save recipe')); });

    expect(savedRow()).toMatchObject({ title: 'Pesto pasta', meal_type: 'lunch', servings: 2 });
    expect(JSON.parse(savedRow().ingredients_json).map((i: { item: string }) => i.item)).toEqual(['chicken', 'Bread rolls']);
    expect(router.replace).toHaveBeenCalledWith(`/recipe/${savedRow().id}`);
    expect(mockBump).toHaveBeenCalled();
  });

  it('will not save until a meal is chosen', async () => {
    const s = await check();
    fireEvent.press(s.getByLabelText('Save recipe'));
    expect(upsertRecipes).not.toHaveBeenCalled();
  });

  it('edits, adds and removes ingredients', async () => {
    const s = await check();
    fireEvent.press(s.getByLabelText('Edit chicken, 125 g'));
    fireEvent.changeText(s.getByLabelText('Amount'), '½ cup');
    fireEvent.press(s.getByLabelText('Done'));
    expect(s.getByLabelText('Edit chicken, 120 mL')).toBeTruthy();

    fireEvent.press(s.getByText('+ Add ingredient'));
    fireEvent.changeText(s.getByLabelText('Ingredient'), 'Lemon');
    fireEvent.changeText(s.getByLabelText('Amount'), '1');
    fireEvent.press(s.getByLabelText('Done'));
    expect(s.getByLabelText('Edit Lemon, 1')).toBeTruthy();

    fireEvent.press(s.getByLabelText('Edit chicken, 120 mL'));
    fireEvent.press(s.getByText('Remove'));
    expect(s.queryByText('chicken')).toBeNull();
  });

  it('reads a link, saves its picture, and opens the page as the original', async () => {
    (fetch as unknown as jest.Mock).mockResolvedValue({ ok: true, text: async () => `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Recipe', name: 'Toast', recipeYield: 1, image: 'https://example.com/t.jpg', recipeIngredient: ['1 egg'],
    })}</script>` });
    const s = await check('https://example.com/toast');
    fireEvent.press(s.getByText('See original'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://example.com/toast');
    fireEvent.press(s.getByLabelText('Snack'));
    await act(async () => { fireEvent.press(s.getByLabelText('Save recipe')); });
    expect(savedRow()).toMatchObject({ source_url: 'https://example.com/toast', completeness: 'incomplete' });
    expect((fetchRecipeImages as jest.Mock).mock.calls[0][1]).toEqual([{ recipeId: savedRow().id, imageUrl: 'https://example.com/t.jpg' }]);
    await waitFor(() => expect(mockBump).toHaveBeenCalledTimes(2));
  });

  it('keeps the text and says what to do when nothing is found', async () => {
    const s = await check('hello');
    expect(s.getByText("Couldn't find a recipe in that. Check it includes the ingredients.")).toBeTruthy();
    expect(s.getByLabelText('Recipe link or text').props.value).toBe('hello');
  });

  it('pastes from the clipboard', async () => {
    const s = render(<NewRecipeScreen />);
    await act(async () => { fireEvent.press(s.getByLabelText('Paste')); });
    expect(s.getByLabelText('Recipe link or text').props.value).toBe('Copied text');
  });

  it('leaves an untouched blank form without asking', () => {
    mockParams.mode = 'type';
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const s = render(<NewRecipeScreen />);
    fireEvent.press(s.getByLabelText('Back'));
    expect(router.back).toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('asks before discarding a checked recipe, then returns to the text', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const s = await check();
    fireEvent.press(s.getByLabelText('Back'));
    expect(router.back).not.toHaveBeenCalled();
    act(() => { alert.mock.calls[0][2]?.[1].onPress?.(); });
    expect(s.getByLabelText('Recipe link or text').props.value).toBe(CAPTION);
  });

  it('keeps the recipe on screen when saving fails', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    (upsertRecipes as jest.Mock).mockRejectedValue(new Error('full'));
    const s = await check();
    fireEvent.press(s.getByLabelText('Lunch'));
    await act(async () => { fireEvent.press(s.getByLabelText('Save recipe')); });
    expect(alert).toHaveBeenCalledWith("Couldn't save that recipe.", 'Please try again.');
    expect(router.replace).not.toHaveBeenCalled();
    expect(s.getByLabelText('Name').props.value).toBe('Pesto pasta');
  });

  it('starts blank when typing one in', () => {
    mockParams.mode = 'type';
    const s = render(<NewRecipeScreen />);
    expect(s.getByText('New recipe')).toBeTruthy();
    expect(s.queryByText('See original')).toBeNull();
    expect(s.getByText('Add a name to save this recipe.')).toBeTruthy();
  });

  it('keeps only digits in number fields', () => {
    mockParams.mode = 'type';
    const s = render(<NewRecipeScreen />);
    fireEvent.changeText(s.getByLabelText('Serves'), '2 people');
    expect(s.getByLabelText('Serves').props.value).toBe('2');
  });

  // Otherwise Android gives the last field its focus back when the sheet closes, and the keyboard returns.
  it('puts the keyboard away before opening a line to edit', () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    mockParams.mode = 'type';
    const s = render(<NewRecipeScreen />);
    fireEvent.press(s.getByText('+ Add ingredient'));
    expect(dismiss).toHaveBeenCalled();
  });

  it('shows estimated calories until some are typed in', () => {
    mockParams.mode = 'type';
    const s = render(<NewRecipeScreen />);
    fireEvent.changeText(s.getByLabelText('Serves'), '2');
    fireEvent.press(s.getByText('+ Add ingredient'));
    fireEvent.changeText(s.getByLabelText('Ingredient'), 'Chicken breast');
    fireEvent.changeText(s.getByLabelText('Amount'), '400 g');
    fireEvent.press(s.getByText('Done'));
    expect(s.getByText('About 196 cal and 45g protein per serve')).toBeTruthy();
    fireEvent.changeText(s.getByLabelText('Calories per serve'), '250');
    expect(s.queryByText(/^About/)).toBeNull();
  });
});
