import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { HeaderAction } from '../../../components/ui/HeaderAction';

describe('HeaderAction', () => {
  it('runs the action, using the label as its accessible name', () => {
    const onPress = jest.fn();
    const { getByLabelText } = render(<HeaderAction label="Import recipes" onPress={onPress} />);
    fireEvent.press(getByLabelText('Import recipes'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled', () => {
    const onPress = jest.fn();
    const { getByLabelText } = render(
      <HeaderAction label="New plan" accessibilityLabel="Start a new plan" onPress={onPress} disabled />,
    );
    fireEvent.press(getByLabelText('Start a new plan'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
