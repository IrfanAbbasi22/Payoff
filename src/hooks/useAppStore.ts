import { create } from 'zustand';

import { getDatabase } from '@/lib/db/client';
import { DEFAULT_SETTINGS, type AppSettings } from '@/lib/db/queries/settings';
import type { ISODate } from '@/types/domain';
import { setDefaultDateFormat } from '@/utils/format';
import { summarizePortfolio, type PortfolioSummary } from '@/lib/engine/portfolio';
import { listLoanStates, type LoanState } from '@/features/loans/services/loanService';
import { listCashbooks } from '@/features/cashbook/services/cashbookService';
import type { CashbookState, CycleSummary } from '@/types/cashbook';
import { listSavings } from '@/features/savings/services/savingsService';
import type { SavingsState } from '@/types/savings';
import { listDues } from '@/features/dues/services/duesService';
import type { DuesState } from '@/types/dues';
import { listCards } from '@/features/cards/services/cardsService';
import type { CardsState } from '@/types/cards';
import { listNotes } from '@/features/notes/services/notesService';
import { listTargets } from '@/features/targets/services/targetsService';
import type { TargetsState, TargetSummary } from '@/types/targets';
import type { StickyNote } from '@/types/notes';
import { loadSettings, saveSetting } from '@/features/settings/services/settingsService';
import { today, type ServiceContext } from '@/lib/serviceContext';
import { newUuid } from '@/utils/uuid';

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
  /** Cash books for businesses, with every cycle worked out. */
  cashbooks: CashbookState[];
  /** Money kept in places, by person, with totals worked out. */
  savings: SavingsState;
  /** Money owed to the user and by the user, worked out as of today. */
  dues: DuesState;
  /** Credit cards, with limit, outstanding and available worked out. */
  cards: CardsState;
  /** Sticky notes, pinned first, then the latest edited. */
  notes: StickyNote[];
  /** Savings targets, each with its schedule worked out as of today. */
  targets: TargetsState;
  settings: AppSettings;
  init: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Re-read only the sticky notes: a note saves as it is typed, and needs no loan replay. */
  refreshNotes: () => Promise<void>;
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
  cashbooks: [],
  savings: { people: [], places: [], entries: [], summary: { total: 0, byPerson: [], byPlace: [] } },
  dues: {
    dues: [],
    payments: [],
    changes: [],
    summary: { toMe: { total: 0, left: 0, items: [] }, byMe: { total: 0, left: 0, items: [] }, settled: [] },
  },
  cards: { cards: [], summary: { limit: 0, outstanding: 0, available: 0, overLimit: 0, items: [] } },
  notes: [],
  targets: { targets: [], deposits: [], pauses: [], payouts: [], items: [], totals: { saved: 0, total: 0, behind: 0, progress: 0, activeCount: 0 } },
  settings: DEFAULT_SETTINGS,

  init: async () => {
    if (get().status === 'loading' || get().status === 'ready') return;
    set({ status: 'loading', error: null });
    try {
      const db = await getDatabase();
      const ctx: ServiceContext = { db, now: clock, newId: newUuid };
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
    const cashbooks = await listCashbooks(ctx);
    const savings = await listSavings(ctx);
    const dues = await listDues(ctx);
    const cards = await listCards(ctx);
    const notes = await listNotes(ctx);
    const targets = await listTargets(ctx);
    set({ loans, portfolio, asOf, cashbooks, savings, dues, cards, notes, targets });
  },

  refreshNotes: async () => {
    const ctx = get().ctx;
    if (!ctx) return;
    set({ notes: await listNotes(ctx) });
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

/** Tell listeners (Drive sync) that local data changed outside mutate(), e.g. after a restore. */
export function notifyLocalChange(): void {
  for (const l of changeListeners) l();
}

/**
 * Run a write through a service, then reload derived state. `only: 'notes'`
 * reloads just the sticky notes, for writes that touch nothing else.
 */
export async function mutate<T>(fn: (ctx: ServiceContext) => Promise<T>, opts: { only?: 'notes' } = {}): Promise<T> {
  const { ctx, refresh, refreshNotes } = useAppStore.getState();
  if (!ctx) throw new Error('Database not ready');
  const result = await fn(ctx);
  await (opts.only === 'notes' ? refreshNotes() : refresh());
  notifyLocalChange();
  return result;
}

export function useLoanState(id: string | undefined): LoanState | undefined {
  return useAppStore((s) => s.loans.find((l) => l.loan.id === id));
}

export function useTarget(id: string | undefined): TargetSummary | undefined {
  return useAppStore((s) => s.targets.items.find((t) => t.target.id === id));
}

export function useCashbook(businessId: string | undefined): CashbookState | undefined {
  return useAppStore((s) => s.cashbooks.find((b) => b.business.id === businessId));
}

/** The cash book and cycle a cycle id belongs to. */
export function useCycle(cycleId: string | undefined): { book: CashbookState; summary: CycleSummary } | undefined {
  const books = useAppStore((s) => s.cashbooks);
  for (const book of books) {
    const summary = book.cycles.find((c) => c.cycle.id === cycleId);
    if (summary) return { book, summary };
  }
  return undefined;
}
