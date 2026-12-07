import { activitiesRepo } from '@/lib/db/queries/activities';
import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import type { LoanInput } from '@/features/loans/schemas/loanSchemas';
import { createLoan, getLoanState } from '@/features/loans/services/loanService';
import { recordPayment } from '@/features/payments/services/paymentService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
// 7 Dec 2026, the day the Navi screenshots were taken.
const clock = new Date(2026, 11, 7, 15, 17);

async function open(): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `id-${++n}` };
}
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

// Navi cash loan, added part-way: 6 of 15 EMIs paid, ₹3,640 a month, last ₹2,475 on 4 Sep 2027.
const navi = (over: Partial<LoanInput> = {}): LoanInput => ({
  name: 'Navi',
  lender: 'Navi',
  category: 'personal',
  originalAmount: 9000000,
  principal: 2808539,
  annualRate: 2996,
  interestType: 'reducing',
  tenureMonths: 9,
  emi: 364000,
  emiDay: 4,
  startDate: '2026-12-04',
  firstEmiDate: '2027-01-04',
  emiRounding: 'rupee',
  prepayAccrual: 'daily',
  brokenPeriod: 'none',
  notes: null,
  priorEmis: 6,
  ...over,
});

describe('running loans', () => {
  test('creates a running loan', async () => {
    const ctx = await open();
    const id = await createLoan(ctx, navi());
    const state = await getLoanState(ctx, id);
    expect(state.loan.priorEmis).toBe(6);
    expect(state.snapshot.outstanding).toBe(2808539);
    expect(state.snapshot.schedule.map((r) => r.number)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15]);
    const [created] = await activitiesRepo.listForLoan(ctx.db, id);
    expect(created!.summary).toContain('6 of 15 EMIs already paid');
  });

  test('validation', async () => {
    const ctx = await open();
    await expect(createLoan(ctx, navi({ priorEmis: -1 }))).rejects.toBeInstanceOf(ServiceError);
    await expect(createLoan(ctx, navi({ priorEmis: 475, tenureMonths: 9 }))).rejects.toBeInstanceOf(ServiceError);
  });

  test('regular loans keep null', async () => {
    const ctx = await open();
    const { priorEmis: _omit, ...regular } = navi();
    const id = await createLoan(ctx, { ...regular, principal: 9000000, tenureMonths: 15, emi: 726700, startDate: '2026-06-04', firstEmiDate: '2026-07-04' });
    expect((await getLoanState(ctx, id)).loan.priorEmis).toBeNull();
  });

  test('payments use the lender EMI number', async () => {
    const ctx = await open();
    const id = await createLoan(ctx, navi());
    const late = { ...ctx, now: () => new Date(2027, 0, 5, 10, 0) };
    await recordPayment(late, { loanId: id, installmentSeq: 1, paidOn: '2027-01-04', amount: 364000, charges: 0, mode: 'auto_debit', reference: null, notes: null });
    const [latest] = await activitiesRepo.listForLoan(ctx.db, id);
    expect(latest!.summary).toBe('EMI #7 paid: ₹3,640');
    await expect(
      recordPayment(late, { loanId: id, installmentSeq: 1, paidOn: '2027-01-05', amount: 100, charges: 0, mode: 'upi', reference: null, notes: null }),
    ).rejects.toThrow('EMI #7 is already fully paid');
  });

  test('sync carries prior_emis', async () => {
    const a = await open();
    const id = await createLoan(a, navi());
    const data = await readLocalSyncData(a.db);
    expect(data.tables.loans[0]!.prior_emis).toBe(6);
    const b = await open();
    await applySyncData(b, data);
    expect((await getLoanState(b, id)).loan.priorEmis).toBe(6);
  });
});
