import React from 'react';
import { Text } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';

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

/** The connection outlives the provider, so each test loads the modules as a newly started app would. */
function startApp() {
  let app!: ReturnType<typeof load>;
  function load() {
    jest.doMock('react', () => React);
    const { DatabaseProvider, useDb } = require('../../providers/DatabaseProvider') as typeof import('../../providers/DatabaseProvider');
    function Consumer() {
      return <Text>{useDb() ? 'ready' : 'not ready'}</Text>;
    }
    return {
      open: require('expo-sqlite').openDatabaseAsync as jest.Mock,
      runMigrations: require('../../lib/db/migrations').runMigrations as jest.Mock,
      reDerive: require('../../lib/plan/reDeriveActivePlan').reDeriveActivePlan as jest.Mock,
      launch: () => render(<DatabaseProvider><Consumer /></DatabaseProvider>),
    };
  }
  jest.isolateModules(() => { app = load(); });
  return app;
}

describe('DatabaseProvider', () => {
  it('renders children and provides db once migrations complete', async () => {
    const { getByText } = startApp().launch();
    await waitFor(() => expect(getByText('ready')).toBeTruthy());
  });

  it('opens one connection when the screen restarts, during launch or later', async () => {
    // Two opens share a native connection that closes under both once either is collected.
    const app = startApp();
    const first = app.launch();
    const second = app.launch();
    await waitFor(() => expect(second.getByText('ready')).toBeTruthy());
    first.unmount();
    const third = app.launch();
    await waitFor(() => expect(third.getByText('ready')).toBeTruthy());
    expect(app.open).toHaveBeenCalledTimes(1);
    expect(app.runMigrations).toHaveBeenCalledTimes(1);
  });

  it('re-derives after upgrading past v8, and not on a later launch', async () => {
    // v8 re-keys shopping lines by generic name; the active plan's list has
    // to be rebuilt against the new keys before anything reads it.
    const upgrade = startApp();
    upgrade.runMigrations.mockResolvedValueOnce({ fromVersion: 7 });
    const first = upgrade.launch();
    await waitFor(() => expect(first.getByText('ready')).toBeTruthy());
    expect(upgrade.reDerive).toHaveBeenCalledTimes(1);

    const later = startApp();
    const next = later.launch();
    await waitFor(() => expect(next.getByText('ready')).toBeTruthy());
    expect(later.reDerive).not.toHaveBeenCalled();
  });

  it('still opens if the post-upgrade re-derivation fails', async () => {
    const app = startApp();
    app.runMigrations.mockResolvedValueOnce({ fromVersion: 7 });
    app.reDerive.mockRejectedValueOnce(new Error('boom'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { getByText } = app.launch();
    await waitFor(() => expect(getByText('ready')).toBeTruthy());
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
