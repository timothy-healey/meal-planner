import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockUpdateNotes = jest.fn().mockResolvedValue(undefined);
const mockUpdateServings = jest.fn().mockResolvedValue(undefined);
const mockGetNutritionForIngredients = jest.fn().mockResolvedValue({});
const mockSetImage = jest.fn().mockResolvedValue(undefined);
const mockRemoveImage = jest.fn().mockResolvedValue(undefined);
const mockDeleteRecipe = jest.fn().mockResolvedValue(undefined);
const mockUpsert = jest.fn().mockResolvedValue('new-product-id');

const mockRecipeBase = {
  id: 'r1',
  title: 'Chicken Stir-fry',
  meal_type: 'dinner',
  servings: 3,
  calories_per_serve: 480,
  protein_per_serve_g: 38,
  cook_method: 'stir-fry',
  prep_minutes: 10,
  cook_minutes: 15,
  ingredients: [
    { item: 'Chicken breast', amount: { kind: 'measured', value: 600, unit: 'g' } },
  ],
  method_steps: ['Brown the chicken.', 'Add broccoli.'],
  is_favourite: false,
  notes: null as string | null,
  image_file: null as string | null,
};

const mockRecipesState = { current: [{ ...mockRecipeBase }] };

jest.mock('../../hooks/useRecipes', () => ({
  useRecipes: () => ({
    recipes: mockRecipesState.current,
    loading: false,
    getById: jest.fn(),
    updateNotes: mockUpdateNotes,
    updateServings: mockUpdateServings,
    setImage: mockSetImage,
    removeImage: mockRemoveImage,
    deleteRecipe: mockDeleteRecipe,
  }),
}));

const mockPlanState = { source: 'self_built', inPlan: new Set<string>() };
jest.mock('../../hooks/usePlan', () => ({
  usePlan: () => ({ plan: { row: { id: 'p1', source: mockPlanState.source } } }),
}));
jest.mock('../../hooks/useInPlanRecipes', () => ({
  useInPlanRecipes: () => mockPlanState.inPlan,
}));

const mockAddToPlan = { ready: true, inPlan: new Set<string>(), totalServes: 0, add: jest.fn(), remove: jest.fn() };
jest.mock('../../hooks/useAddToPlan', () => ({ useAddToPlan: () => mockAddToPlan }));

jest.mock('../../hooks/useProducts', () => ({
  useProducts: () => ({
    upsert: mockUpsert,
    getById: jest.fn().mockResolvedValue(null),
    getByKey: jest.fn().mockResolvedValue(null),
    getNutritionForIngredients: mockGetNutritionForIngredients,
  }),
}));

jest.mock('../../hooks/useRecipeIngredients', () => ({
  useRecipeIngredients: () => ({
    updateIngredient: jest.fn(),
    addIngredient: jest.fn(),
    deleteIngredient: jest.fn(),
  }),
}));

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: 'r1' }),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(undefined),
}));

// IngredientSheet reaches into useIngredientSuggestions which calls useDb.
// Stable refs avoid render-loop on the consuming useEffect's dep array.
const mockSuggestionQuery = jest.fn().mockResolvedValue([]);
const mockSuggestionInvalidate = jest.fn();
jest.mock('../../hooks/useIngredientSuggestions', () => ({
  useIngredientSuggestions: () => ({
    query: mockSuggestionQuery,
    invalidate: mockSuggestionInvalidate,
  }),
}));

jest.mock('../../lib/recipes/images', () => ({ recipeImageUri: () => null }));

const mockPicker = {
  requestMediaLibraryPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
};
jest.mock('expo-image-picker', () => ({
  __esModule: true,
  requestMediaLibraryPermissionsAsync: (...a: unknown[]) => mockPicker.requestMediaLibraryPermissionsAsync(...a),
  requestCameraPermissionsAsync: (...a: unknown[]) => mockPicker.requestCameraPermissionsAsync(...a),
  launchImageLibraryAsync: (...a: unknown[]) => mockPicker.launchImageLibraryAsync(...a),
  launchCameraAsync: (...a: unknown[]) => mockPicker.launchCameraAsync(...a),
}));

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: 'opened' }) }));

import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import RecipeDetailScreen from '../../app/recipe/[id]';

function setNotes(notes: string | null) {
  mockRecipesState.current = [{ ...mockRecipeBase, notes }];
}

describe('RecipeDetailScreen — add to plan', () => {
  afterEach(() => { mockAddToPlan.inPlan = new Set(); mockAddToPlan.ready = true; });

  it('adds the recipe being read', () => {
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add to plan'));
    expect(mockAddToPlan.add).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', servings: 3 }));
  });

  it("says when it's in the plan, and can take it out", () => {
    mockAddToPlan.inPlan = new Set(['r1']);
    const { getByText, getByLabelText, queryByLabelText } = render(<RecipeDetailScreen />);
    expect(getByText('In your plan')).toBeTruthy();
    expect(queryByLabelText('Add to plan')).toBeNull();
    fireEvent.press(getByLabelText('Remove from plan'));
    expect(mockAddToPlan.remove).toHaveBeenCalledWith('r1');
  });

  it('offers nothing until the plan has been read', () => {
    mockAddToPlan.ready = false;
    const { queryByLabelText } = render(<RecipeDetailScreen />);
    expect(queryByLabelText('Add to plan')).toBeNull();
  });
});

describe('RecipeDetailScreen — notes', () => {
  beforeEach(() => {
    mockUpdateNotes.mockClear();
    setNotes(null);
  });

  it('renders the header pill with "+ Note" copy when no notes are set', () => {
    const { getByText } = render(<RecipeDetailScreen />);
    expect(getByText(/^\+\s*Note$/)).toBeTruthy();
  });

  it('renders the header pill with "Note" + pencil affordance when notes exist', () => {
    setNotes('sauce too thin');
    const { getByLabelText } = render(<RecipeDetailScreen />);
    expect(getByLabelText('Edit notes')).toBeTruthy();
  });

  it('does not render a Notes section when notes are null', () => {
    const { queryByText } = render(<RecipeDetailScreen />);
    // CategoryHeader uppercases its label — guard against the rendered form.
    expect(queryByText('NOTES')).toBeNull();
  });

  it('renders the Notes section + body text when notes exist', () => {
    setNotes('sauce too thin, try thighs next time');
    const { getByText } = render(<RecipeDetailScreen />);
    // CategoryHeader uppercases its label in the rendered output.
    expect(getByText('NOTES')).toBeTruthy();
    expect(getByText('sauce too thin, try thighs next time')).toBeTruthy();
  });

  it('opens the notes sheet when the header pill is tapped', () => {
    const { getByLabelText, getByPlaceholderText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add notes'));
    expect(getByPlaceholderText(/What worked/i)).toBeTruthy();
  });

  it('opens the notes sheet when the Notes card is tapped', () => {
    setNotes('sauce too thin');
    const { getByText, getByPlaceholderText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByText('sauce too thin'));
    expect(getByPlaceholderText(/What worked/i)).toBeTruthy();
  });

  it('calls updateNotes with the saved value when the sheet saves', async () => {
    const { getByLabelText, getByPlaceholderText, getByText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add notes'));
    fireEvent.changeText(getByPlaceholderText(/What worked/i), 'doubled the broccoli');
    fireEvent.press(getByText('Save notes'));
    await waitFor(() => expect(mockUpdateNotes).toHaveBeenCalledWith('r1', 'doubled the broccoli'));
  });

  it('calls updateNotes(r1, null) when the sheet saves whitespace', async () => {
    setNotes('previous notes');
    const { getByText: gbt, getByPlaceholderText, getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Edit notes'));
    fireEvent.changeText(getByPlaceholderText(/What worked/i), '   ');
    fireEvent.press(gbt('Save notes'));
    await waitFor(() => expect(mockUpdateNotes).toHaveBeenCalledWith('r1', null));
  });
});

import * as Clipboard from 'expo-clipboard';
import { act } from '@testing-library/react-native';

// Wait for: (a) the effect has fired, (b) the .then microtask has resolved,
// (c) the second render has flushed. After this, rollup reflects the configured
// links and handleCopy will read the post-link state.
async function flushLinks() {
  await waitFor(() => expect(mockGetNutritionForIngredients).toHaveBeenCalled());
  await act(async () => { await Promise.resolve(); });
}

describe('RecipeDetailScreen — copy recipe', () => {
  beforeEach(() => {
    (Clipboard.setStringAsync as jest.Mock).mockClear();
    mockGetNutritionForIngredients.mockReset().mockResolvedValue({});
    setNotes(null);
  });

  it('produces the legacy 2-macro line when no nutrition links exist', async () => {
    mockGetNutritionForIngredients.mockResolvedValue({});
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(text).toMatch(/Serves 3 \| 480 kcal \| P 38g \| stir-fry/);
    expect(text).not.toContain('Notes:');
  });

  it('produces all four macros when rollup is available', async () => {
    mockGetNutritionForIngredients.mockResolvedValue({
      0: {
        id: 'fn1', brand: '', product_name: 'Chicken', item_name: 'Chicken',
        basis: 'per_100g',
        cal_per_basis: 165, protein_per_basis: 31, carbs_per_basis: 0, fat_per_basis: 3.6,
        updated_at: '2026-05-24',
      },
    });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    // 600g chicken @ 165cal/100g across 3 servings = 330cal/serve.
    // Only one ingredient, fully linked so the total is used.
    expect(text).toMatch(/\| 330 kcal \| P 62g \| C 0g \| F 7g \|/);
    expect(text).not.toContain('~');
  });

  it("keeps the recipe's own numbers, everywhere, until every ingredient has nutrition", async () => {
    mockRecipesState.current = [{
      ...mockRecipeBase,
      ingredients: [
        { item: 'Chicken', amount: { kind: 'measured', value: 600, unit: 'g' } },
        { item: 'Broccoli', amount: { kind: 'measured', value: 300, unit: 'g' } },
      ],
    }];
    mockGetNutritionForIngredients.mockResolvedValue({
      0: {
        id: 'fn1', brand: '', product_name: 'Chicken', item_name: 'Chicken',
        basis: 'per_100g',
        cal_per_basis: 165, protein_per_basis: 31, carbs_per_basis: 0, fat_per_basis: 3.6,
        updated_at: '2026-05-24',
      },
      // broccoli intentionally unlinked
    });
    const { getByLabelText, getByText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(text).toMatch(/Serves 3 \| 480 kcal \| P 38g \| stir-fry/);
    // The tagged ingredient still shows its own numbers.
    expect(text).toContain('Chicken | 990 kcal');
    expect(getByText('480 kcal')).toBeTruthy();
    fireEvent.press(getByLabelText('Edit serves, currently 3'));
    expect(getByText('480 kcal per serve')).toBeTruthy();
  });

  it('appends a Notes: block when notes are present', async () => {
    setNotes('sauce too thin — try cornstarch slurry');
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(text).toContain('\n\nNotes:\nsauce too thin — try cornstarch slurry');
    expect(text.endsWith('sauce too thin — try cornstarch slurry')).toBe(true);
  });

  it('omits Notes: when notes is whitespace-only', async () => {
    setNotes('   ');
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(text).not.toContain('Notes:');
  });

  it('appends per-ingredient macros to a linked ingredient line', async () => {
    mockGetNutritionForIngredients.mockResolvedValue({
      0: {
        id: 'fn1', brand: '', product_name: 'Chicken', item_name: 'Chicken',
        basis: 'per_100g',
        cal_per_basis: 165, protein_per_basis: 31, carbs_per_basis: 0, fat_per_basis: 3.6,
        updated_at: '2026-05-24',
      },
    });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    // Contributions are whole-recipe, not per-serve: 600g @ 165cal/100g = 990.
    expect(text).toContain('- 600 g Chicken breast | 990 kcal | P 186g | C 0g | F 22g');
  });

  it('leaves an unlinked ingredient line in the plain format', async () => {
    mockRecipesState.current = [{
      ...mockRecipeBase,
      ingredients: [
        { item: 'Chicken', amount: { kind: 'measured', value: 600, unit: 'g' } },
        { item: 'Broccoli', amount: { kind: 'measured', value: 300, unit: 'g' } },
      ],
    }];
    mockGetNutritionForIngredients.mockResolvedValue({
      0: {
        id: 'fn1', brand: '', product_name: 'Chicken', item_name: 'Chicken',
        basis: 'per_100g',
        cal_per_basis: 165, protein_per_basis: 31, carbs_per_basis: 0, fat_per_basis: 3.6,
        updated_at: '2026-05-24',
      },
      // broccoli intentionally unlinked
    });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(text).toContain('- 600 g Chicken | 990 kcal | P 186g | C 0g | F 22g');
    expect(text).toContain('\n- 300 g Broccoli\n');
  });

  it('leaves every ingredient line plain when no nutrition links exist', async () => {
    mockGetNutritionForIngredients.mockResolvedValue({});
    const { getByLabelText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Copy recipe to clipboard'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalled());
    const text: string = (Clipboard.setStringAsync as jest.Mock).mock.calls[0][0];
    expect(text).toContain('\n- 600 g Chicken breast\n');
  });
});

describe('RecipeDetailScreen — serves', () => {
  beforeEach(() => {
    mockUpdateServings.mockClear();
    mockGetNutritionForIngredients.mockReset().mockResolvedValue({});
    setNotes(null);
  });

  it('renders the serves pill as a button', () => {
    const { getByLabelText } = render(<RecipeDetailScreen />);
    expect(getByLabelText('Edit serves, currently 3')).toBeTruthy();
  });

  it('opens the serves stepper when the pill is tapped', () => {
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Edit serves, currently 3'));
    expect(getByLabelText('Increase serves')).toBeTruthy();
  });

  it('seeds the stepper preview from the stored per-serve calories when untagged', () => {
    const { getByLabelText, getByText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Edit serves, currently 3'));
    expect(getByText('480 kcal per serve')).toBeTruthy();
  });

  it('seeds the stepper preview from the rollup when ingredients are tagged', async () => {
    mockGetNutritionForIngredients.mockResolvedValue({
      0: {
        id: 'fn1', brand: '', product_name: 'Chicken', item_name: 'Chicken',
        basis: 'per_100g',
        cal_per_basis: 165, protein_per_basis: 31, carbs_per_basis: 0, fat_per_basis: 3.6,
        updated_at: '2026-05-24',
      },
    });
    const { getByLabelText, getByText } = render(<RecipeDetailScreen />);
    await flushLinks();
    fireEvent.press(getByLabelText('Edit serves, currently 3'));
    // 600g @ 165cal/100g = 990 total, over 3 serves = 330.
    expect(getByText('330 kcal per serve')).toBeTruthy();
  });

  it('calls updateServings with the chosen count on Done', async () => {
    const { getByLabelText, getByText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Edit serves, currently 3'));
    fireEvent.press(getByLabelText('Increase serves'));
    fireEvent.press(getByText('Done'));
    await waitFor(() => expect(mockUpdateServings).toHaveBeenCalledWith('r1', 4));
  });

  it('closes the stepper after saving', async () => {
    const { getByLabelText, getByText, queryByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Edit serves, currently 3'));
    fireEvent.press(getByText('Done'));
    await waitFor(() => expect(queryByLabelText('Increase serves')).toBeNull());
  });
});

describe('RecipeDetailScreen — provenance', () => {
  const URL = 'https://example.com/r';
  function setProv(extra: Record<string, unknown>) {
    mockRecipesState.current = [{ ...mockRecipeBase, ...extra }];
  }
  beforeEach(() => (WebBrowser.openBrowserAsync as jest.Mock).mockClear());

  it('shows creator and link, and opens the original', () => {
    setProv({ creator: '@hermanathome', source_url: URL });
    const { getByText, getByRole } = render(<RecipeDetailScreen />);
    expect(getByText('@hermanathome · Open original')).toBeTruthy();
    fireEvent.press(getByRole('link'));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(URL);
  });

  it('adds the @ only when missing', () => {
    setProv({ creator: 'hermanathome', source_url: URL });
    const { getByText } = render(<RecipeDetailScreen />);
    expect(getByText('@hermanathome · Open original')).toBeTruthy();
  });

  it('shows the link alone without a creator', () => {
    setProv({ creator: null, source_url: URL });
    const { getByText } = render(<RecipeDetailScreen />);
    expect(getByText('Open original')).toBeTruthy();
  });

  it('shows nothing without a source_url', () => {
    setProv({ creator: '@x', source_url: null });
    const { queryByText, queryByRole } = render(<RecipeDetailScreen />);
    expect(queryByText(/Open original/)).toBeNull();
    expect(queryByRole('link')).toBeNull();
  });

  it('shows the completeness label, and none for full', () => {
    setProv({ completeness: 'amounts_missing' });
    const first = render(<RecipeDetailScreen />);
    expect(first.getByText('Amounts missing')).toBeTruthy();
    first.unmount();
    setProv({ completeness: 'full' });
    const { queryByText } = render(<RecipeDetailScreen />);
    expect(queryByText('Amounts missing')).toBeNull();
  });
});


describe('RecipeDetailScreen — photo', () => {
  type Button = { text: string; onPress?: () => void };
  let alertSpy: jest.SpyInstance;

  const buttons = (): Button[] => alertSpy.mock.calls[0][2] as Button[];

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockRecipesState.current = [{ ...mockRecipeBase }];
  });
  afterEach(() => alertSpy.mockRestore());

  it('opens the photo menu without Remove when there is no picture', () => {
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add photo'));
    expect(buttons().map((b) => b.text)).toEqual(['Choose photo', 'Take photo', 'Cancel']);
  });

  it('offers Remove photo when there is a picture, and removes it', () => {
    mockRecipesState.current = [{ ...mockRecipeBase, image_file: 'r1.jpg' }];
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Change photo'));
    expect(buttons().map((b) => b.text)).toEqual(['Choose photo', 'Take photo', 'Remove photo', 'Cancel']);
    buttons()[2].onPress!();
    expect(mockRemoveImage).toHaveBeenCalledWith('r1');
  });

  it('can be dismissed without choosing: Android drops the fourth button, Cancel', () => {
    mockRecipesState.current = [{ ...mockRecipeBase, image_file: 'r1.jpg' }];
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Change photo'));
    expect(alertSpy.mock.calls[0][3]).toEqual({ cancelable: true });
  });

  it('saves the picked photo', async () => {
    mockPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true });
    mockPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add photo'));
    buttons()[0].onPress!();
    await waitFor(() => expect(mockSetImage).toHaveBeenCalledWith('r1', 'file:///p.jpg'));
    expect(mockPicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsEditing: true, aspect: [1, 1] }));
  });

  it("tells you when the picture couldn't be saved", async () => {
    mockPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true });
    mockPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.jpg' }] });
    mockSetImage.mockRejectedValueOnce(new Error('disk full'));
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add photo'));
    buttons()[0].onPress!();
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Couldn't save that picture."));
  });

  it("tells you when the picture couldn't be removed", async () => {
    mockRecipesState.current = [{ ...mockRecipeBase, image_file: 'r1.jpg' }];
    mockRemoveImage.mockRejectedValueOnce(new Error('locked'));
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Change photo'));
    buttons()[2].onPress!();
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Couldn't remove that picture."));
  });

  it('changes nothing when the picker is cancelled', async () => {
    mockPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
    mockPicker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add photo'));
    buttons()[1].onPress!();
    await waitFor(() => expect(mockPicker.launchCameraAsync).toHaveBeenCalled());
    expect(mockSetImage).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it('explains once when photo access is denied', async () => {
    mockPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: false });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add photo'));
    buttons()[0].onPress!();
    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(2));
    expect(alertSpy.mock.calls[1][0]).toBe('Allow photo access in Settings to add a picture.');
    expect(mockPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(mockSetImage).not.toHaveBeenCalled();
  });

  it('explains when camera access is denied', async () => {
    mockPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Add photo'));
    buttons()[1].onPress!();
    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(2));
    expect(alertSpy.mock.calls[1][0]).toBe('Allow camera access in Settings to add a picture.');
  });
});

describe('RecipeDetailScreen — delete', () => {
  type Button = { text: string; style?: string; onPress?: () => void };
  let alertSpy: jest.SpyInstance;

  const press = () => {
    const screen = render(<RecipeDetailScreen />);
    fireEvent.press(screen.getByLabelText('Delete recipe'));
    const [title, message, buttons] = alertSpy.mock.calls[0] as [string, string, Button[]];
    return { screen, title, message, buttons };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockRecipesState.current = [{ ...mockRecipeBase }];
    mockPlanState.source = 'self_built';
    mockPlanState.inPlan = new Set();
  });
  afterEach(() => alertSpy.mockRestore());

  it('asks first, and deletes nothing until confirmed', () => {
    const { title, message, buttons } = press();
    expect(title).toBe('Delete Chicken Stir-fry?');
    expect(message).toBe("This can't be undone.");
    expect(buttons.map((b) => b.text)).toEqual(['Cancel', 'Delete']);
    expect(mockDeleteRecipe).not.toHaveBeenCalled();
  });

  it('deletes and goes back once confirmed', async () => {
    const { buttons } = press();
    buttons[1].onPress!();
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(mockDeleteRecipe).toHaveBeenCalledWith('r1');
  });

  it('says it also leaves a self-built plan and its shopping list', () => {
    mockPlanState.inPlan = new Set(['r1']);
    expect(press().message).toBe(
      "It's in your current plan, so it will come out of the plan and the shopping list too. This can't be undone.");
  });

  it('says an imported plan stays as it is', () => {
    mockPlanState.source = 'imported';
    mockPlanState.inPlan = new Set(['r1']);
    expect(press().message).toBe(
      "It's in your current plan. The schedule and shopping list will stay as they are. This can't be undone.");
  });

  it('stays put and says so when the delete fails', async () => {
    mockDeleteRecipe.mockRejectedValueOnce(new Error('locked'));
    const { buttons } = press();
    buttons[1].onPress!();
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith("Couldn't delete that recipe."));
    expect(router.back).not.toHaveBeenCalled();
  });

  it('offers a way back when the recipe is gone', () => {
    mockRecipesState.current = [];
    const { getByLabelText } = render(<RecipeDetailScreen />);
    fireEvent.press(getByLabelText('Go back'));
    expect(router.back).toHaveBeenCalled();
  });
});

describe('RecipeDetail — small screens fixes', () => {
  it('labels back neutrally, since a recipe opens from several places', () => {
    mockRecipesState.current = [{ ...mockRecipeBase }];
    const s = render(<RecipeDetailScreen />);
    expect(s.getByText('‹ Back')).toBeTruthy();
  });
  it('says so when there is no method', () => {
    mockRecipesState.current = [{ ...mockRecipeBase, method_steps: [] }];
    const s = render(<RecipeDetailScreen />);
    expect(s.getByText('No method for this recipe.')).toBeTruthy();
  });
});
