import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SelfBuiltPlanView } from '../../components/SelfBuiltPlanView';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../hooks/usePlanRecipes', () => ({
  usePlanRecipes: () => ({ rows: [], loading: false, setServes: jest.fn(), removeRecipe: jest.fn() }),
}));
jest.mock('../../hooks/useBuildPlan', () => ({ useBuildPlan: () => ({ buildPlan: jest.fn() }) }));
jest.mock('../../hooks/useRecipes', () => ({ useRecipes: () => ({ recipes: [], loading: false }) }));
jest.mock('../../hooks/useProductMap', () => ({ useProductMap: () => new Map() }));
jest.mock('../../hooks/useShoppingItems', () => ({ useShoppingItems: () => ({ items: [], reload: jest.fn() }) }));

it('opens Settings, where backups live', () => {
  const s = render(<SelfBuiltPlanView planId="p" />);
  fireEvent.press(s.getByLabelText('Settings'));
  expect(router.push).toHaveBeenCalledWith('/settings');
});
