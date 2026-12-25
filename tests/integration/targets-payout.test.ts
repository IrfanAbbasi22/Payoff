import type { SqlDb } from '@/lib/db/sql';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import { createDue, listDues } from '@/features/dues/services/duesService';
import { createLoan, getLoanState } from '@/features/loans/services/loanService';
import { addExtra, createTarget, listTargets, recordPayout, type TargetInput } from '@/features/targets/services/targetsService';
import { clearsBy } from '@/lib/engine/targets';
import type { ISODate } from '@/types/domain';
import { openTestDatabase } from '../fixtures/testDb';

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
const clock = new Date(2027, 0, 4, 10, 0);

async function open(): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `id-${String(++n).padStart(4, '0')}` };
}
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? e.code : `not a ServiceError: ${String(e)}`;
  }
  return 'resolved';
};

/** The same database, except that statements matching `pattern` fail: to prove a transaction rolls back. */
function failing(db: SqlDb, pattern: RegExp): SqlDb {
  return {
    exec: (sql) => db.exec(sql),
    run: async (sql, params) => {
      if (pattern.test(sql)) throw new Error('disk full');
      return db.run(sql, params);
    },
    all: (sql, params) => db.all(sql, params),
    first: (sql, params) => db.first(sql, params),
    transaction: (fn) => db.transaction((tx) => fn(failing(tx, pattern))),
  };
}

const monthly = (over: Partial<TargetInput> = {}): TargetInput => ({
  name: 'Pay back Dad',
  kind: 'flat',
  frequency: 'monthly',
  startDate: '2027-01-04',
  count: 10,
  startAmount: 500_000,
  step: 0,
  goalTotal: null,
  missedRule: 'carry',
  accountLabel: null,
  allocDueId: null,
  allocLoanId: null,
  color: 'green',
  icon: 'wallet',
  notes: null,
  ...over,
});

async function owingDad(ctx: ServiceContext) {
  return createDue(ctx, { direction: 'by_me', kind: 'one_time', personName: 'Dad', title: 'Borrowed for the bike', startedOn: '2026-12-01', notes: null, amount: 2_000_000, dueOn: '2027-12-31' });
}

const dadLeft = async (ctx: ServiceContext) => (await listDues(ctx)).summary.byMe.items.find((s) => s.due.personName === 'Dad')!.left;

describe('payouts from a target', () => {
  test('a payout to a "You owe" entry reduces its balance', async () => {
    const ctx = await open();
    const dueId = await owingDad(ctx);
    const id = await createTarget(ctx, monthly({ allocDueId: dueId }));
    await addExtra(ctx, id, { amount: 800_000, paidOn: '2027-01-04', source: 'Bonus', note: null });
    await recordPayout(ctx, id, { amount: 700_000, paidOn: '2027-01-04', note: null });
    expect(await dadLeft(ctx)).toBe(1_300_000);
    const s = (await listTargets(ctx)).items[0]!;
    expect(s).toMatchObject({ saved: 800_000, paidOut: 700_000, available: 100_000 });
    const payment = (await listDues(ctx)).payments[0]!;
    expect(payment).toMatchObject({ amount: 700_000, note: 'From Pay back Dad' });
    expect(s.payouts[0]!.paymentId).toBe(payment.id);
  });

  test('a failure rolls back both the payment and the payout', async () => {
    const ctx = await open();
    const dueId = await owingDad(ctx);
    const id = await createTarget(ctx, monthly({ allocDueId: dueId }));
    await addExtra(ctx, id, { amount: 800_000, paidOn: '2027-01-04', source: null, note: null });
    const broken: ServiceContext = { ...ctx, db: failing(ctx.db, /INSERT INTO target_payouts/) };
    await expect(recordPayout(broken, id, { amount: 700_000, paidOn: '2027-01-04', note: null })).rejects.toThrow('disk full');
    expect(await dadLeft(ctx)).toBe(2_000_000);
    expect((await listDues(ctx)).payments).toHaveLength(0);
    expect((await listTargets(ctx)).payouts).toHaveLength(0);
  });

  test('the debt refusing the payment leaves the target untouched', async () => {
    const ctx = await open();
    const dueId = await owingDad(ctx);
    const id = await createTarget(ctx, monthly({ allocDueId: dueId }));
    await addExtra(ctx, id, { amount: 3_000_000, paidOn: '2027-01-04', source: null, note: null });
    expect(await failure(recordPayout(ctx, id, { amount: 2_500_000, paidOn: '2027-01-04', note: null }))).toBe('OVERPAYMENT');
    expect((await listTargets(ctx)).payouts).toHaveLength(0);
  });

  test('refuses more than is saved, and a target with no link', async () => {
    const ctx = await open();
    const dueId = await owingDad(ctx);
    const linked = await createTarget(ctx, monthly({ allocDueId: dueId }));
    expect(await failure(recordPayout(ctx, linked, { amount: 100, paidOn: '2027-01-04', note: null }))).toBe('NOT_ENOUGH');
    const loose = await createTarget(ctx, monthly());
    expect(await failure(recordPayout(ctx, loose, { amount: 100, paidOn: '2027-01-04', note: null }))).toBe('NOT_LINKED');
  });

  test('a payout to a loan pays the oldest unpaid EMI', async () => {
    const ctx = await open();
    const loanId = await createLoan(ctx, {
      name: 'Bike loan',
      lender: 'Bank',
      category: 'personal',
      originalAmount: 20_000_000,
      principal: 20_000_000,
      annualRate: 1800,
      interestType: 'reducing',
      tenureMonths: 30,
      emi: 832_800,
      emiDay: 5,
      startDate: '2026-12-05',
      firstEmiDate: '2027-01-05',
      emiRounding: 'rupee',
      prepayAccrual: 'daily',
      brokenPeriod: 'none',
      notes: null,
    });
    const id = await createTarget(ctx, monthly({ allocLoanId: loanId }));
    await addExtra(ctx, id, { amount: 1_000_000, paidOn: '2027-01-04', source: null, note: null });
    await recordPayout(ctx, id, { amount: 500_000, paidOn: '2027-01-04', note: null });
    const state = await getLoanState(ctx, loanId);
    expect(state.facts.payments).toHaveLength(1);
    expect(state.facts.payments[0]).toMatchObject({ installmentSeq: 1, amount: 500_000 });
    expect(state.snapshot.schedule[0]!.status).toBe('partial');
    expect(await failure(recordPayout(ctx, id, { amount: 400_000, paidOn: '2027-01-04', note: null }))).toBe('OVERPAYMENT');
  });

  test('says when the target clears the debt', async () => {
    const ctx = await open();
    const dueId = await owingDad(ctx);
    const id = await createTarget(ctx, monthly({ allocDueId: dueId }));
    const s = (await listTargets(ctx)).items.find((x) => x.target.id === id)!;
    // ₹5,000 a month from 4 Jan: ₹20,000 after the fourth deposit.
    expect(clearsBy(s, await dadLeft(ctx), '2027-01-04' as ISODate)).toBe('2027-04-04');
  });
});
