import React from 'react';
import { render } from '@testing-library/react-native';
import { RecipeThumb } from '../../components/RecipeThumb';

const mockUri = jest.fn();
jest.mock('../../lib/recipes/images', () => ({
  recipeImageUri: (name: string | null) => mockUri(name),
}));

describe('RecipeThumb', () => {
  it('renders the picture when the file exists', () => {
    mockUri.mockReturnValue('file:///doc/recipe-images/a.jpg');
    const { getByTestId, queryByTestId } = render(<RecipeThumb imageFile="a.jpg" size={56} />);
    expect(getByTestId('recipe-thumb-image').props.source).toEqual({ uri: 'file:///doc/recipe-images/a.jpg' });
    expect(queryByTestId('recipe-thumb-placeholder')).toBeNull();
  });

  it('renders the placeholder when there is no picture', () => {
    mockUri.mockReturnValue(null);
    const { getByTestId, queryByTestId } = render(<RecipeThumb imageFile={null} size={56} />);
    expect(getByTestId('recipe-thumb-placeholder')).toBeTruthy();
    expect(queryByTestId('recipe-thumb-image')).toBeNull();
  });

  it('renders the placeholder when the named file is missing', () => {
    mockUri.mockReturnValue(null);
    const { getByTestId } = render(<RecipeThumb imageFile="gone.jpg" size={40} />);
    expect(getByTestId('recipe-thumb-placeholder')).toBeTruthy();
  });
});
