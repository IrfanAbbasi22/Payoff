import * as Crypto from 'expo-crypto';
import { create } from 'zustand';

import { getDatabase } from '../db/expoDb';
import { DEFAULT_SETTINGS, type AppSettings } from '../db/repositories/settings';
import type { ISODate } from '../domain/types';
import { setDefaultDateFormat } from '../lib/format';
import { summarizePortfolio, type PortfolioSummary } from '../engine/portfolio';
import { listLoanStates, loadSettings, saveSetting, today, type LoanState, type ServiceContext } from '../services';

/**
 * Thin cache over the services. Screens read derived state from here and send
 * every write through a service, then call refresh(). No business logic lives
 * in the store.
 */
interface AppState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  ctx: ServiceContext | null;
  asOf: ISODate;
  loans: LoanState[];
  portfolio: PortfolioSummary | null;
  settings: AppSettings;
  init: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Re-read settings and data, e.g. after restoring a backup. */
  reload: () => Promise<void>;
  setSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
}

const clock = () => new Date();

export const useAppStore = create<AppState>((set, get) => ({
  status: 'idle',
  error: null,
  ctx: null,
  asOf: today({ now: clock }),
  loans: [],
  portfolio: null,
  settings: DEFAULT_SETTINGS,

  init: async () => {
    if (get().status === 'loading' || get().status === 'ready') return;
    set({ status: 'loading', error: null });
    try {
      const db = await getDatabase();
      const ctx: ServiceContext = { db, now: clock, newId: () => Crypto.randomUUID() };
      const settings = await loadSettings(ctx);
      setDefaultDateFormat(settings.dateFormat);
      set({ ctx, settings });
      await get().refresh();
      set({ status: 'ready' });
    } catch (e) {
      set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  },

  refresh: async () => {
    const ctx = get().ctx;
    if (!ctx) return;
    const asOf = today(ctx);
    const loans = await listLoanStates(ctx);
    const portfolio = summarizePortfolio(
      loans.map((l) => ({ loan: l.loan, snapshot: l.snapshot })),
      asOf,
      8,
    );
    set({ loans, portfolio, asOf });
  },

  reload: async () => {
    const ctx = get().ctx;
    if (!ctx) return;
    const settings = await loadSettings(ctx);
    setDefaultDateFormat(settings.dateFormat);
    set({ settings });
    await get().refresh();
  },

  setSetting: async (key, value) => {
    const ctx = get().ctx;
    set({ settings: { ...get().settings, [key]: value } });
    if (key === 'dateFormat') setDefaultDateFormat(value as string);
    if (ctx) await saveSetting(ctx, key, value);
    // Re-derive so every screen re-renders with the new preference.
    await get().refresh();
  },
}));

/** Service context for screens; only rendered after init succeeded. */
export function useServiceContext(): ServiceContext {
  const ctx = useAppStore((s) => s.ctx);
  if (!ctx) throw new Error('Database not ready');
  return ctx;
}

const changeListeners = new Set<() => void>();

/** Called after every local write (used to schedule a sync). Returns an unsubscribe function. */
export function onLocalChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Run a write through a service, then reload derived state. */
export async function mutate<T>(fn: (ctx: ServiceContext) => Promise<T>): Promise<T> {
  const { ctx, refresh } = useAppStore.getState();
  if (!ctx) throw new Error('Database not ready');
  const result = await fn(ctx);
  await refresh();
  for (const l of changeListeners) l();
  return result;
}

export function useLoanState(id: string | undefined): LoanState | undefined {
  return useAppStore((s) => s.loans.find((l) => l.loan.id === id));
}
