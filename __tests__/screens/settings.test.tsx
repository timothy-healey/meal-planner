import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import SettingsScreen from '../../app/settings';
import { buildClaudeContext } from '../../lib/exportContext';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(undefined) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('../../hooks/useImport', () => ({
  useImport: () => ({ importPlan: jest.fn(), status: { type: 'idle' } }),
}));
jest.mock('../../hooks/useBackup', () => ({
  useBackup: () => ({
    saveBackup: jest.fn(), shareBackup: jest.fn(), chooseFolder: jest.fn(),
    folderName: null, restoreBackup: jest.fn(), status: { type: 'idle' },
  }),
}));
jest.mock('../../hooks/usePlan', () => ({ usePlan: () => ({ plan: null }) }));
jest.mock('../../hooks/useBuildPlan', () => ({ useBuildPlan: () => ({ buildPlan: jest.fn() }) }));
jest.mock('../../providers/DatabaseProvider', () => ({
  useDb: () => ({ fake: 'db' }),
  usePlanVersion: () => ({ planVersion: 0, bumpPlanVersion: jest.fn() }),
}));
jest.mock('../../lib/exportContext', () => ({ buildClaudeContext: jest.fn().mockResolvedValue('{"x":1}') }));

describe('SettingsScreen, Claude context', () => {
  beforeAll(() => jest.useFakeTimers());
  afterAll(() => jest.useRealTimers());

  it('copies the context with no active plan', async () => {
    const { getByLabelText, getByText } = render(<SettingsScreen />);
    expect(getByText(/recipe library, generic names and recent purchases/)).toBeTruthy();
    fireEvent.press(getByLabelText('Copy context for Claude'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('{"x":1}'));
    expect(buildClaudeContext).toHaveBeenCalledWith({ fake: 'db' }, null);
  });
});
