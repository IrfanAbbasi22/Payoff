import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import {
  addEntry,
  closeCycle,
  createBusiness,
  deleteBusiness,
  deleteEntry,
  listCashbooks,
  renameBusiness,
  reopenCycle,
  updateCycle,
  updateEntry,
} from '@/features/cashbook/services/cashbookService';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import type { LoanInput } from '@/features/loans/schemas/loanSchemas';
import { createLoan } from '@/features/loans/services/loanService';
import { createBackup, parseBackup, restoreBackup } from '@/features/settings/services/backupService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { emptySyncData, mergeSyncData } from '@/features/sync/utils/merge';

const loan: LoanInput = {
  name: 'Fibe',
  lender: 'Fibe',
  category: 'personal',
  originalAmount: 20000000,
  principal: 20000000,
  annualRate: 1800,
  interestType: 'reducing',
  tenureMonths: 30,
  emi: 832800,
  emiDay: 5,
  startDate: '2026-01-05',
  firstEmiDate: '2026-02-05',
  emiRounding: 'rupee',
  prepayAccrual: 'daily',
  brokenPeriod: 'none',
  notes: null,
};

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
let clock = new Date(2026, 11, 7, 15, 0); // 7 Dec 2026, local

async function open(name = 'dev'): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `${name}-${String(++n).padStart(4, '0')}` };
}
beforeEach(() => {
  clock = new Date(2026, 11, 7, 15, 0);
});
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

const takings = (cycleId: string, rupees: number, entryDate = '2026-11-21') => ({ cycleId, kind: 'in' as const, entryDate, amount: rupees * 100, label: null, note: null });
const expense = (cycleId: string, rupees: number, label: string, entryDate = '2026-11-23') => ({ cycleId, kind: 'out' as const, entryDate, amount: rupees * 100, label, note: null });

async function boutique(ctx: ServiceContext) {
  const id = await createBusiness(ctx, { name: 'Paradise Boutique', openedOn: '2026-11-21', openingBalance: 320300 });
  const [book] = await listCashbooks(ctx);
  return { id, cycleId: book!.current.cycle.id };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? e.code : `not a ServiceError: ${String(e)}`;
  }
  return 'resolved';
};

describe('cash book service', () => {
  test('creating a business opens a cycle', async () => {
    const ctx = await open();
    await boutique(ctx);
    const [book] = await listCashbooks(ctx);
    expect(book!.business.name).toBe('Paradise Boutique');
    expect(book!.cycles).toHaveLength(1);
    expect(book!.current.cycle).toMatchObject({ openedOn: '2026-11-21', closedAt: null, openingOverride: 320300 });
    expect(book!.current.available).toBe(320300);
  });

  test('entries and validation', async () => {
    const ctx = await open();
    const { cycleId } = await boutique(ctx);
    await addEntry(ctx, takings(cycleId, 3975));
    await addEntry(ctx, expense(cycleId, 264, 'Other'));
    expect((await listCashbooks(ctx))[0]!.current).toMatchObject({ totalIn: 397500, totalOut: 26400, available: 320300 + 397500 - 26400 });

    expect(await code(addEntry(ctx, { ...takings(cycleId, 0) }))).toBe('VALIDATION');
    expect(await code(addEntry(ctx, takings(cycleId, 10, '2026-12-08')))).toBe('FUTURE_DATE');
    expect(await code(addEntry(ctx, expense(cycleId, 10, '   ')))).toBe('VALIDATION');
    expect(await code(addEntry(ctx, expense(cycleId, 10, 'x'.repeat(41))))).toBe('VALIDATION');
    expect(await code(addEntry(ctx, { ...takings(cycleId, 10), cycleId: 'nope' }))).toBe('NOT_FOUND');
  });

  test('count cash carries forward', async () => {
    const ctx = await open();
    const { cycleId } = await boutique(ctx);
    await addEntry(ctx, expense(cycleId, 12494, 'Everything'));
    const next = await closeCycle(ctx, cycleId, new Date(2026, 10, 23, 22, 0).toISOString());
    const [book] = await listCashbooks(ctx);
    expect(book!.cycles).toHaveLength(2);
    expect(book!.cycles[0]!.cycle.closedAt).not.toBeNull();
    expect(book!.current.cycle).toMatchObject({ id: next, openedOn: '2026-11-24', closedAt: null, openingOverride: null });
    expect(book!.current).toMatchObject({ opening: 320300 - 1249400, carried: true });
    expect(await code(closeCycle(ctx, cycleId, clock.toISOString()))).toBe('CYCLE_NOT_OPEN');
  });

  test('corrections flow forward', async () => {
    const ctx = await open();
    const { cycleId } = await boutique(ctx);
    const e = await addEntry(ctx, takings(cycleId, 1000));
    const c2 = (await closeCycle(ctx, cycleId, clock.toISOString()))!;
    await updateEntry(ctx, e, { kind: 'in', entryDate: '2026-11-21', amount: 200000, label: null, note: 'UPI' });
    expect((await listCashbooks(ctx))[0]!.current.opening).toBe(320300 + 200000);

    await updateCycle(ctx, c2, { openedOn: '2026-12-08', openingOverride: -60000 });
    await updateEntry(ctx, e, { kind: 'in', entryDate: '2026-11-21', amount: 500000, label: null, note: null });
    expect((await listCashbooks(ctx))[0]!.current).toMatchObject({ opening: -60000, carried: false });

    await updateCycle(ctx, c2, { openedOn: '2026-12-08', openingOverride: null });
    expect((await listCashbooks(ctx))[0]!.current).toMatchObject({ opening: 320300 + 500000, carried: true });
    expect(await code(updateCycle(ctx, c2, { openedOn: '2026-11-01', openingOverride: null }))).toBe('VALIDATION');
  });

  test('reopen', async () => {
    const ctx = await open();
    const { cycleId } = await boutique(ctx);
    const c2 = (await closeCycle(ctx, cycleId, clock.toISOString()))!;
    await reopenCycle(ctx, cycleId);
    let [book] = await listCashbooks(ctx);
    expect(book!.cycles).toHaveLength(1);
    expect(book!.current.cycle.closedAt).toBeNull();
    expect(await ctx.db.first('SELECT row_id FROM sync_tombstones WHERE table_name = ? AND row_id = ?', ['cash_cycles', c2])).not.toBeNull();

    const c3 = (await closeCycle(ctx, cycleId, clock.toISOString()))!;
    await addEntry(ctx, takings(c3, 50, '2026-12-07'));
    expect(await code(reopenCycle(ctx, cycleId))).toBe('CYCLE_NOT_EMPTY');
    expect(await code(reopenCycle(ctx, c3))).toBe('CYCLE_NOT_LATEST');
    [book] = await listCashbooks(ctx);
    expect(book!.cycles).toHaveLength(2);
  });

  test('delete entry and business', async () => {
    const ctx = await open();
    const { id, cycleId } = await boutique(ctx);
    const e = await addEntry(ctx, takings(cycleId, 100));
    await deleteEntry(ctx, e);
    expect((await listCashbooks(ctx))[0]!.current.entries).toHaveLength(0);
    await renameBusiness(ctx, id, 'Paradise');
    expect((await listCashbooks(ctx))[0]!.business.name).toBe('Paradise');
    await addEntry(ctx, takings(cycleId, 100));
    await deleteBusiness(ctx, id);
    expect(await listCashbooks(ctx)).toEqual([]);
    expect(await ctx.db.all('SELECT id FROM cash_cycles')).toEqual([]);
    expect(await ctx.db.all('SELECT id FROM cash_entries')).toEqual([]);
    expect(await ctx.db.first('SELECT row_id FROM sync_tombstones WHERE table_name = ?', ['businesses'])).toEqual({ row_id: id });
  });

  test('sync keeps cash book rows', async () => {
    const a = await open('a');
    await createLoan(a, loan);
    const { cycleId } = await boutique(a);
    await addEntry(a, takings(cycleId, 3975));
    await addEntry(a, expense(cycleId, 264, 'Other'));
    const data = await readLocalSyncData(a.db);
    expect(data.tables.businesses).toHaveLength(1);
    expect(data.tables.cash_cycles).toHaveLength(1);
    expect(data.tables.cash_entries).toHaveLength(2);
    expect(mergeSyncData(data, emptySyncData()).tables.cash_entries).toHaveLength(2);
    const b = await open('b');
    await applySyncData(b, data);
    expect(await listCashbooks(b)).toEqual(await listCashbooks(a));
  });

  test('deleted business cascades in merge', async () => {
    const a = await open('a');
    const { id, cycleId } = await boutique(a);
    await addEntry(a, takings(cycleId, 100));
    const b = await open('b');
    await applySyncData(b, await readLocalSyncData(a.db));
    clock = new Date(2026, 11, 7, 16, 0);
    await deleteBusiness(a, id);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.businesses).toEqual([]);
    expect(merged.tables.cash_cycles).toEqual([]);
    expect(merged.tables.cash_entries).toEqual([]);
  });

  test('backup includes the cash book', async () => {
    const a = await open('a');
    const { cycleId } = await boutique(a);
    await addEntry(a, takings(cycleId, 100));
    const backup = await createBackup(a);
    expect(backup.tables.businesses).toHaveLength(1);
    expect(backup.tables.cash_cycles).toHaveLength(1);
    expect(backup.tables.cash_entries).toHaveLength(1);
    const b = await open('b');
    await restoreBackup(b, backup);
    expect(await listCashbooks(b)).toEqual(await listCashbooks(a));
  });

  test('older backups without the cash book still restore', async () => {
    const a = await open('a');
    await createLoan(a, loan);
    const backup = await createBackup(a);
    const old = { ...backup, schemaVersion: 3, tables: { ...backup.tables } as Partial<typeof backup.tables> };
    delete old.tables.businesses;
    delete old.tables.cash_cycles;
    delete old.tables.cash_entries;
    const b = await open('b');
    const parsed = await parseBackup(b, JSON.stringify(old));
    await restoreBackup(b, parsed);
    expect(await b.db.all('SELECT id FROM loans')).toHaveLength(1);
    expect(await listCashbooks(b)).toEqual([]);
  });

  test('closing an older open cycle does not add another', async () => {
    const ctx = await open();
    const { id, cycleId } = await boutique(ctx);
    // Simulate a merge that left two open cycles.
    await ctx.db.run(
      `INSERT INTO cash_cycles (id, business_id, opened_on, closed_at, opening_override_paise, created_at, updated_at) VALUES ('later', ?, '2026-11-24', NULL, NULL, '2026-11-24T00:00:00.000Z', '2026-11-24T00:00:00.000Z')`,
      [id],
    );
    expect(await closeCycle(ctx, cycleId, clock.toISOString())).toBeNull();
    const [book] = await listCashbooks(ctx);
    expect(book!.cycles).toHaveLength(2);
    expect(book!.current.cycle.id).toBe('later');
  });
});
