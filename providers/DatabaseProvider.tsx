import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import * as SQLite from 'expo-sqlite';
import { runMigrations } from '../lib/db/migrations';
import { reDeriveActivePlan } from '../lib/plan/reDeriveActivePlan';

type DB = SQLite.SQLiteDatabase;

interface PlanVersionContextValue {
  planVersion: number;
  bumpPlanVersion: () => void;
}

const DbContext = createContext<DB | null>(null);
const PlanVersionContext = createContext<PlanVersionContextValue>({ planVersion: 0, bumpPlanVersion: () => {} });

let opening: Promise<DB> | null = null;

/**
 * One connection for the life of the app, however often the provider mounts. Android can restart
 * the screen while the app keeps running (a text size change does it). Opening again then hands
 * back the same native connection, which expo-sqlite closes for both once the first is garbage
 * collected, and every read after that fails.
 */
function openOnce(): Promise<DB> {
  opening ??= openAndMigrate().catch((e) => { opening = null; throw e; });
  return opening;
}

async function openAndMigrate(): Promise<DB> {
  const database = await SQLite.openDatabaseAsync('meal-planner.db');
  const { fromVersion } = await runMigrations(database);
  if (fromVersion < 8) {
    // v8 re-keyed shopping lines by generic name. Rebuild the active
    // plan's list against the new keys once; the migration leaves that to
    // Planning. A failure here must not keep the app from opening — the
    // next edit to the plan re-derives anyway.
    try {
      await reDeriveActivePlan(database);
    } catch (e) {
      console.warn('Re-deriving the shopping list after upgrade failed', e);
    }
  }
  return database;
}

export function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB | null>(null);
  const [planVersion, setPlanVersion] = useState(0);
  const bumpPlanVersion = useCallback(() => setPlanVersion(v => v + 1), []);

  useEffect(() => {
    openOnce().then(setDb);
  }, []);

  if (!db) return null;
  return (
    <DbContext.Provider value={db}>
      <PlanVersionContext.Provider value={{ planVersion, bumpPlanVersion }}>
        {children}
      </PlanVersionContext.Provider>
    </DbContext.Provider>
  );
}

export function useDb(): DB {
  const db = useContext(DbContext);
  if (!db) throw new Error('useDb must be used inside DatabaseProvider');
  return db;
}

export function usePlanVersion() {
  return useContext(PlanVersionContext);
}
