import type { SqlDb } from '@/lib/db/sql';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import {
  addExtra,
  clearPeriod,
  createTarget,
  deleteExtra,
  deleteTarget,
  listTargets,
  markMissed,
  markPaid,
  markSkipped,
  pauseTarget,
  resumeTarget,
  setTargetArchived,
  updateTarget,
  type TargetInput,
} from '@/features/targets/services/targetsService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { mergeSyncData } from '@/features/sync/utils/merge';
import { createBackup, parseBackup, restoreBackup } from '@/features/settings/services/backupService';
import { openTestDatabase } from '../fixtures/testDb';

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
let clock = new Date(2027, 0, 4, 10, 0); // Mon 4 Jan 2027, local

async function open(name = 'dev'): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `${name}-${String(++n).padStart(4, '0')}` };
}
const setDay = (y: number, m: number, d: number) => {
  clock = new Date(y, m - 1, d, 10, 0);
};
beforeEach(() => setDay(2027, 1, 4));
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? { code: e.code, message: e.message, fields: e.fields } : { code: `not a ServiceError: ${String(e)}`, message: '', fields: {} };
  }
  return { code: 'resolved', message: '', fields: {} };
};

export const challenge = (over: Partial<TargetInput> = {}): TargetInput => ({
  name: '₹50 weekly challenge',
  kind: 'step_up',
  frequency: 'weekly',
  startDate: '2027-01-04',
  count: 52,
  startAmount: 5000,
  step: 5000,
  goalTotal: null,
  missedRule: 'carry',
  accountLabel: 'IDFC RD',
  allocDueId: null,
  allocLoanId: null,
  color: 'blue',
  icon: 'flag',
  notes: null,
  ...over,
});

const one = async (ctx: ServiceContext, id: string) => (await listTargets(ctx)).items.find((s) => s.target.id === id)!;

describe('targets service', () => {
  test('create and list', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    const s = await one(ctx, id);
    expect(s).toMatchObject({ total: 6_890_000, saved: 0, count: 52, status: 'active' });
    expect(s.target.accountLabel).toBe('IDFC RD');
    expect(s.next).toMatchObject({ seq: 1, dueDate: '2027-01-04', planned: 5000 });
  });

  test('validation', async () => {
    const ctx = await open();
    expect((await failure(createTarget(ctx, challenge({ name: ' ' })))).code).toBe('VALIDATION');
    expect((await failure(createTarget(ctx, challenge({ count: 521 })))).fields).toHaveProperty('count');
    expect((await failure(createTarget(ctx, challenge({ startAmount: 0 })))).fields).toHaveProperty('startAmount');
    expect((await failure(createTarget(ctx, challenge({ step: -100 })))).fields).toHaveProperty('step');
    expect((await failure(createTarget(ctx, challenge({ kind: 'goal', goalTotal: null })))).fields).toHaveProperty('goalTotal');
    expect((await failure(createTarget(ctx, challenge({ allocDueId: 'a', allocLoanId: 'b' })))).fields).toHaveProperty('allocDueId');
  });

  test('mark paid defaults to the planned amount and today; the amount can be edited', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    await markPaid(ctx, id, 1);
    let s = await one(ctx, id);
    expect(s.periods[0]).toMatchObject({ status: 'paid', actual: 5000, paidOn: '2027-01-04' });
    await markPaid(ctx, id, 1, { amount: 3000 });
    s = await one(ctx, id);
    expect(s.periods[0]).toMatchObject({ status: 'partial', actual: 3000, planned: 5000 });
    expect(s.saved).toBe(3000);
    expect((await failure(markPaid(ctx, id, 2, { paidOn: '2027-01-05' }))).code).toBe('FUTURE_DATE');
    expect((await failure(markPaid(ctx, id, 53))).code).toBe('VALIDATION');
    await clearPeriod(ctx, id, 1);
    expect((await one(ctx, id)).saved).toBe(0);
  });

  test('missed with carry forward moves the amount to the next period; skipped drops it', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    setDay(2027, 1, 12);
    await markPaid(ctx, id, 1);
    await markMissed(ctx, id, 2);
    let s = await one(ctx, id);
    expect(s.periods[2]!.planned).toBe(15000 + 10000);
    await markPaid(ctx, id, 3);
    s = await one(ctx, id);
    expect(s.periods[2]).toMatchObject({ status: 'paid', actual: 25000 });
    await markSkipped(ctx, id, 4);
    expect((await one(ctx, id)).periods[4]!.planned).toBe(25000);
  });

  test('missed with spread keeps the total', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge({ missedRule: 'spread' }));
    await markMissed(ctx, id, 1);
    const s = await one(ctx, id);
    expect(s.periods.at(-1)!.plannedRunning).toBe(6_890_000);
  });

  test('pause 2 weeks then resume: paid rows unchanged, end date moves 2 weeks', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    await markPaid(ctx, id, 1);
    setDay(2027, 1, 11);
    await markPaid(ctx, id, 2);
    const before = await one(ctx, id);
    setDay(2027, 1, 12);
    await pauseTarget(ctx, id);
    expect((await one(ctx, id)).status).toBe('paused');
    setDay(2027, 1, 26);
    await resumeTarget(ctx, id);
    const after = await one(ctx, id);
    expect(after.status).toBe('active');
    expect(after.periods.slice(0, 2)).toEqual(before.periods.slice(0, 2));
    expect(after.endDate).toBe('2028-01-10');
    expect(before.endDate).toBe('2027-12-27');
    expect(after.next).toMatchObject({ seq: 3, dueDate: '2027-02-01' });
  });

  test('extra deposits', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    const x = await addExtra(ctx, id, { amount: 1_000_000, paidOn: '2027-01-04', source: 'Freelance', note: null });
    let s = await one(ctx, id);
    expect(s.saved).toBe(1_000_000);
    expect(s.extras[0]).toMatchObject({ source: 'Freelance', amount: 1_000_000 });
    await deleteExtra(ctx, x);
    s = await one(ctx, id);
    expect(s.saved).toBe(0);
  });

  test('editing keeps recorded periods; the start is fixed once something is recorded', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    await markPaid(ctx, id, 1);
    await updateTarget(ctx, id, challenge({ name: 'Renamed', step: 10000 }));
    const s = await one(ctx, id);
    expect(s.target.name).toBe('Renamed');
    expect(s.periods[0]!.planned).toBe(5000);
    expect(s.periods[1]!.planned).toBe(15000);
    expect((await failure(updateTarget(ctx, id, challenge({ startDate: '2027-01-11' })))).fields).toHaveProperty('startDate');
    expect((await failure(updateTarget(ctx, id, challenge({ frequency: 'monthly', count: 12 })))).fields).toHaveProperty('frequency');
  });

  test('archive, restore and delete', async () => {
    const ctx = await open();
    const id = await createTarget(ctx, challenge());
    await setTargetArchived(ctx, id, true);
    expect((await one(ctx, id)).status).toBe('archived');
    expect((await failure(markPaid(ctx, id, 1))).code).toBe('TARGET_ARCHIVED');
    expect((await listTargets(ctx)).totals.activeCount).toBe(0);
    await setTargetArchived(ctx, id, false);
    await markPaid(ctx, id, 1);
    await deleteTarget(ctx, id);
    const all = await listTargets(ctx);
    expect(all.targets).toHaveLength(0);
    expect(all.deposits).toHaveLength(0);
  });

  test('two devices recording the same period meet in one row through sync', async () => {
    const a = await open('a');
    const id = await createTarget(a, challenge());
    const b = await open('b');
    await applySyncData(b, await readLocalSyncData(a.db));
    await markPaid(a, id, 1, { amount: 4000 });
    clock = new Date(clock.getTime() + 60_000);
    await markPaid(b, id, 1);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.target_deposits).toHaveLength(1);
    expect(merged.tables.target_deposits[0]).toMatchObject({ amount_paise: 5000 });
    await applySyncData(a, merged);
    expect((await one(a, id)).saved).toBe(5000);
  });

  test('a deleted target takes its rows with it in a merge, and targets survive a backup', async () => {
    const a = await open('a');
    const id = await createTarget(a, challenge());
    await markPaid(a, id, 1);
    await addExtra(a, id, { amount: 100, paidOn: '2027-01-04', source: null, note: null });
    const b = await open('b');
    await applySyncData(b, await readLocalSyncData(a.db));
    const backup = await parseBackup(b, JSON.stringify(await createBackup(b)));
    await deleteTarget(a, id);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.savings_targets).toHaveLength(0);
    expect(merged.tables.target_deposits).toHaveLength(0);
    await restoreBackup(a, backup);
    expect((await one(a, id)).saved).toBe(5100);
  });
});
