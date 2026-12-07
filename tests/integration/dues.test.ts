import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import {
  changeDueDate,
  createDue,
  deleteDue,
  deletePayment,
  listDues,
  recordPayment,
  reopenDue,
  settleDue,
  updateDue,
  updatePayment,
  type DueInput,
} from '@/features/dues/services/duesService';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import { createBackup, parseBackup, restoreBackup } from '@/features/settings/services/backupService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { mergeSyncData } from '@/features/sync/utils/merge';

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

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? { code: e.code, message: e.message } : { code: `not a ServiceError: ${String(e)}`, message: '' };
  }
  return { code: 'resolved', message: '' };
};

const mobile = (over: Partial<DueInput> = {}): DueInput => ({
  direction: 'to_me',
  kind: 'instalments',
  personName: 'Sameer',
  title: 'Mobile',
  startedOn: '2026-12-05',
  notes: null,
  emi: 200000,
  firstDue: '2027-01-05',
  lastDue: '2027-12-05',
  priorReceived: 0,
  ...over,
});
const loan = (over: Partial<DueInput> = {}): DueInput => ({
  direction: 'to_me',
  kind: 'one_time',
  personName: 'Sameer',
  title: 'Hospital help',
  startedOn: '2026-11-20',
  notes: null,
  amount: 5000000,
  dueOn: '2026-12-31',
  sources: [
    { name: 'Dady', amount: 3500000 },
    { name: 'Irfan', amount: 1500000 },
  ],
  ...over,
});

describe('dues service', () => {
  test('create both kinds', async () => {
    const ctx = await open();
    const m = await createDue(ctx, mobile());
    const l = await createDue(ctx, loan());
    await createDue(ctx, { direction: 'by_me', kind: 'one_time', personName: 'Ravi', title: 'Borrowed for petrol', startedOn: '2026-12-01', notes: null, amount: 300000, dueOn: '2026-12-20' });
    const s = await listDues(ctx);
    const mob = s.summary.toMe.items.find((i) => i.due.id === m)!;
    expect(mob).toMatchObject({ total: 2400000, emiCount: 12 });
    const lent = s.summary.toMe.items.find((i) => i.due.id === l)!;
    expect(lent.due.sources).toEqual([
      { name: 'Dady', amount: 3500000 },
      { name: 'Irfan', amount: 1500000 },
    ]);
    expect(s.summary.byMe.items.map((i) => i.due.personName)).toEqual(['Ravi']);
  });

  test('validation', async () => {
    const ctx = await open();
    expect((await failure(createDue(ctx, mobile({ direction: 'by_me' })))).code).toBe('VALIDATION');
    const sources = await failure(createDue(ctx, loan({ sources: [{ name: 'Dady', amount: 3500000 }] })));
    expect(sources.code).toBe('VALIDATION');
    expect(sources.message).toContain('add up');
    expect((await failure(createDue(ctx, mobile({ lastDue: '2026-12-01' })))).code).toBe('VALIDATION');
    expect((await failure(createDue(ctx, mobile({ emi: null })))).code).toBe('VALIDATION');
    expect((await failure(createDue(ctx, loan({ dueOn: null })))).code).toBe('VALIDATION');
    expect((await failure(createDue(ctx, loan({ personName: '  ' })))).code).toBe('VALIDATION');
    await createDue(ctx, loan({ sources: [] }));
  });

  test('payments', async () => {
    const ctx = await open();
    const l = await createDue(ctx, loan());
    const over = await failure(recordPayment(ctx, { dueId: l, paidOn: '2026-12-07', amount: 5000100, note: null }));
    expect(over.code).toBe('OVERPAYMENT');
    expect(over.message).toContain('Only');
    expect((await failure(recordPayment(ctx, { dueId: l, paidOn: '2026-12-08', amount: 100, note: null }))).code).toBe('FUTURE_DATE');
    const p = await recordPayment(ctx, { dueId: l, paidOn: '2026-12-07', amount: 5000000, note: 'Kept in locker' });
    expect((await listDues(ctx)).summary.settled.map((s) => s.due.id)).toEqual([l]);
    await updatePayment(ctx, p, { paidOn: '2026-12-06', amount: 4000000, note: null });
    expect((await listDues(ctx)).summary.toMe.left).toBe(1000000);
    await deletePayment(ctx, p);
    expect((await listDues(ctx)).summary.toMe.left).toBe(5000000);
  });

  test('date changes', async () => {
    const ctx = await open();
    const l = await createDue(ctx, loan());
    await changeDueDate(ctx, l, '2027-01-15', 'He asked for two more weeks');
    let s = (await listDues(ctx)).summary.toMe.items[0]!;
    expect(s.due.dueOn).toBe('2027-01-15');
    expect(s.changes.map((c) => [c.fromDate, c.toDate, c.reason])).toEqual([['2026-12-31', '2027-01-15', 'He asked for two more weeks']]);
    expect((await failure(changeDueDate(ctx, l, '2027-01-15', null))).code).toBe('VALIDATION');
    await updateDue(ctx, l, loan({ dueOn: '2027-02-01' }));
    s = (await listDues(ctx)).summary.toMe.items[0]!;
    expect(s.changes.map((c) => c.toDate)).toEqual(['2027-01-15', '2027-02-01']);
    const m = await createDue(ctx, mobile());
    expect((await failure(changeDueDate(ctx, m, '2027-02-01', null))).code).toBe('VALIDATION');
  });

  test('settle, reopen, delete', async () => {
    const ctx = await open();
    const l = await createDue(ctx, loan());
    await recordPayment(ctx, { dueId: l, paidOn: '2026-12-07', amount: 1000000, note: null });
    await settleDue(ctx, l, 'Forgiven');
    let s = await listDues(ctx);
    expect(s.summary.settled[0]).toMatchObject({ forgiven: 4000000, left: 0 });
    expect((await failure(recordPayment(ctx, { dueId: l, paidOn: '2026-12-07', amount: 100, note: null }))).code).toBe('DUE_SETTLED');
    await reopenDue(ctx, l);
    s = await listDues(ctx);
    expect(s.summary.toMe.left).toBe(4000000);
    await changeDueDate(ctx, l, '2027-03-01', null);
    await deleteDue(ctx, l);
    s = await listDues(ctx);
    expect([s.dues, s.payments, s.changes]).toEqual([[], [], []]);
    expect(await ctx.db.first('SELECT row_id FROM sync_tombstones WHERE table_name = ?', ['dues'])).toEqual({ row_id: l });
  });

  test('sync keeps dues and cascades deletes', async () => {
    const a = await open('a');
    const l = await createDue(a, loan());
    await recordPayment(a, { dueId: l, paidOn: '2026-12-07', amount: 1000000, note: null });
    await changeDueDate(a, l, '2027-01-15', null);
    await createDue(a, mobile());
    const data = await readLocalSyncData(a.db);
    expect([data.tables.dues.length, data.tables.due_payments.length, data.tables.due_date_changes.length]).toEqual([2, 1, 1]);
    const b = await open('b');
    await applySyncData(b, data);
    expect(await listDues(b)).toEqual(await listDues(a));

    clock = new Date(2026, 11, 7, 16, 0);
    await deleteDue(a, l);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.dues).toHaveLength(1);
    expect(merged.tables.due_payments).toEqual([]);
    expect(merged.tables.due_date_changes).toEqual([]);
  });

  test('backup round trip, and old backups', async () => {
    const a = await open('a');
    const l = await createDue(a, loan());
    await recordPayment(a, { dueId: l, paidOn: '2026-12-07', amount: 1000000, note: 'UPI' });
    const backup = await createBackup(a);
    expect(backup.tables.dues).toHaveLength(1);
    const b = await open('b');
    await restoreBackup(b, backup);
    expect(await listDues(b)).toEqual(await listDues(a));

    const old = { ...backup, schemaVersion: 5, tables: { ...backup.tables } as Partial<typeof backup.tables> };
    delete old.tables.dues;
    delete old.tables.due_payments;
    delete old.tables.due_date_changes;
    const c = await open('c');
    await restoreBackup(c, await parseBackup(c, JSON.stringify(old)));
    expect((await listDues(c)).dues).toEqual([]);
  });

  test('running instalments keep earlier EMIs', async () => {
    const ctx = await open();
    await createDue(ctx, mobile({ priorReceived: 6, firstDue: '2027-01-05', lastDue: '2027-06-05' }));
    const s = (await listDues(ctx)).summary.toMe.items[0]!;
    expect(s).toMatchObject({ emiCount: 12, paid: 1200000, left: 1200000 });
    expect(s.schedule[0]!.number).toBe(7);
  });
});
