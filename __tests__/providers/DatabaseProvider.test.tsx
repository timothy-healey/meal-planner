import React from 'react';
import { Text } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { DatabaseProvider, useDb } from '../../providers/DatabaseProvider';
import { runMigrations } from '../../lib/db/migrations';
import { reDeriveActivePlan } from '../../lib/plan/reDeriveActivePlan';

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn().mockResolvedValue({
    execAsync: jest.fn().mockResolvedValue(undefined),
    runAsync: jest.fn().mockResolvedValue(undefined),
    getAllAsync: jest.fn().mockResolvedValue([]),
    getFirstAsync: jest.fn().mockResolvedValue(null),
  }),
}));

jest.mock('../../lib/db/migrations', () => ({
  runMigrations: jest.fn().mockResolvedValue({ fromVersion: 8 }),
}));

jest.mock('../../lib/plan/reDeriveActivePlan', () => ({
  reDeriveActivePlan: jest.fn().mockResolvedValue(undefined),
}));

const mockRunMigrations = runMigrations as jest.MockedFunction<typeof runMigrations>;
const mockReDerive = reDeriveActivePlan as jest.MockedFunction<typeof reDeriveActivePlan>;

function Consumer() {
  const db = useDb();
  return <Text>{db ? 'ready' : 'not ready'}</Text>;
}

function launch() {
  return render(
    <DatabaseProvider>
      <Consumer />
    </DatabaseProvider>
  );
}

describe('DatabaseProvider', () => {
  beforeEach(() => {
    mockRunMigrations.mockReset().mockResolvedValue({ fromVersion: 8 });
    mockReDerive.mockReset().mockResolvedValue(undefined);
  });

  it('renders children and provides db once migrations complete', async () => {
    const { getByText } = launch();
    await waitFor(() => expect(getByText('ready')).toBeTruthy());
  });

  it('re-derives once after upgrading past v8, and not on a later launch', async () => {
    // v8 re-keys shopping lines by generic name; the active plan's list has
    // to be rebuilt against the new keys before anything reads it.
    mockRunMigrations.mockResolvedValueOnce({ fromVersion: 7 });
    const first = launch();
    await waitFor(() => expect(first.getByText('ready')).toBeTruthy());
    expect(mockReDerive).toHaveBeenCalledTimes(1);
    first.unmount();

    const later = launch();
    await waitFor(() => expect(later.getByText('ready')).toBeTruthy());
    expect(mockReDerive).toHaveBeenCalledTimes(1);
  });

  it('still opens if the post-upgrade re-derivation fails', async () => {
    mockRunMigrations.mockResolvedValueOnce({ fromVersion: 7 });
    mockReDerive.mockRejectedValueOnce(new Error('boom'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { getByText } = launch();
    await waitFor(() => expect(getByText('ready')).toBeTruthy());
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
