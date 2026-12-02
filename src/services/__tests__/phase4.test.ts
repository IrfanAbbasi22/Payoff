import { activitiesRepo } from '../../db/repositories/activities';
import { DEFAULT_REMINDERS } from '../../db/repositories/settings';
import type { SqlDb } from '../../db/sql';
import { openTestDatabase } from '../../db/testing/nodeDb';
import type { ISODate, Paise } from '../../domain/types';
import type { LoanInput, PrepaymentInput } from '../../domain/validation';
import { planReminders } from '../../lib/reminderPlan';
import { buildReport, csvCell, loansCsv, paymentsCsv, reportHtml, scheduleCsv } from '../../lib/reports';
import {
  calculatedBalanceOn,
  closeLoan,
  createBackup,
  createLoan,
  deleteBalanceCorrection,
  deletePrepayment,
  getLoanState,
  listLoanStates,
  maxPrepayment,
  parseBackup,
  previewPrepayment,
  recordBalanceCorrection,
  recordPayment,
  recordPrepayment,
  recordTermsChange,
  reopenLoan,
  restoreBackup,
  ServiceError,
  updatePrepayment,
  type ServiceContext,
} from '..';

let db: SqlDb & { close(): void };
let ctx: ServiceContext;
let clock = new Date(2025, 3, 10, 9, 30); // 10 Apr 2025 local
let n = 0;

beforeEach(async () => {
  db = await openTestDatabase();
  clock = new Date(2025, 3, 10, 9, 30);
  ctx = { db, now: () => clock, newId: () => `id-${++n}` };
});
afterEach(() => db.close());

// ₹2,00,000 at 18% for 30 months: EMI ₹8,328, total interest ₹49,833.94 (engine golden values).
const loanInput = (over: Partial<LoanInput> = {}): LoanInput => ({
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
  startDate: '2025-01-05',
  firstEmiDate: '2025-02-05',
  emiRounding: 'rupee',
  prepayAccrual: 'daily',
  brokenPeriod: 'none',
  notes: null,
  ...over,
});

const prepay = (loanId: string, over: Partial<PrepaymentInput> = {}): PrepaymentInput => ({
  loanId,
  effectiveDate: '2025-01-05',
  amount: 3000000,
  fee: 0,
  strategy: 'reduce_tenure',
  mode: 'upi',
  reference: null,
  notes: null,
  ...over,
});

async function expectError(p: Promise<unknown>, code: ServiceError['code']) {
  await expect(p).rejects.toMatchObject({ name: 'ServiceError', code });
}

describe('prepayments', () => {
  it('records a prepayment, recalculates the schedule and attributes interest saved', async () => {
    const id = await createLoan(ctx, loanInput());
    const state = await getLoanState(ctx, id);
    expect(state.snapshot.totals.totalInterest).toBe(4983394);

    const preview = previewPrepayment(state, { effectiveDate: '2025-01-05' as ISODate, amount: 3000000 as Paise }, '2025-04-10' as ISODate);
    expect(preview.reduceTenure.interestRemaining).toBe(3449586);
    expect(preview.reduceEmi.emi).toBe(707900);

    const pid = await recordPrepayment(ctx, prepay(id));
    const after = await getLoanState(ctx, id);
    expect(after.snapshot.schedule).toHaveLength(25);
    expect(after.snapshot.totals.totalInterest).toBe(3449586);
    expect(after.snapshot.totals.interestSaved).toBe(4983394 - 3449586);
    const effect = after.snapshot.prepaymentEffects.find((e) => e.prepaymentId === pid);
    expect(effect).toMatchObject({ principalBefore: 20000000, principalAfter: 17000000, emiAfter: 832800 });

    const stored = await db.first<{ interest_saved_paise: number; remaining_after: number }>('SELECT * FROM prepayments WHERE id = ?', [pid]);
    expect(stored?.interest_saved_paise).toBe(4983394 - 3449586);
    const act = (await activitiesRepo.listForLoan(db, id)).find((a) => a.kind === 'prepayment');
    expect(act?.summary).toMatch(/Prepaid ₹30,000 \(reduce tenure\)/);
  });

  it('edits a prepayment strategy and recalculates', async () => {
    const id = await createLoan(ctx, loanInput());
    const pid = await recordPrepayment(ctx, prepay(id));
    await updatePrepayment(ctx, pid, prepay(id, { strategy: 'reduce_emi' }));
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule).toHaveLength(30);
    expect(s.snapshot.schedule[0]?.emi).toBe(707900);
    expect(s.snapshot.totals.totalInterest).toBe(4235732);
    expect((await activitiesRepo.listForLoan(db, id))[0]?.kind).toBe('prepayment_edited');
  });

  it('deletes a prepayment and restores the original schedule', async () => {
    const id = await createLoan(ctx, loanInput());
    const pid = await recordPrepayment(ctx, prepay(id));
    await deletePrepayment(ctx, pid);
    const s = await getLoanState(ctx, id);
    expect(s.facts.prepayments).toHaveLength(0);
    expect(s.snapshot.totals.totalInterest).toBe(4983394);
    expect((await db.first<{ deleted_at: string | null }>('SELECT deleted_at FROM prepayments WHERE id = ?', [pid]))?.deleted_at).not.toBeNull();
  });

  it('handles multiple prepayments', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPrepayment(ctx, prepay(id));
    await recordPrepayment(ctx, prepay(id, { effectiveDate: '2025-03-20', amount: 2000000, strategy: 'reduce_emi' }));
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.prepaymentEffects).toHaveLength(2);
    expect(s.snapshot.totals.prepaid).toBe(5000000);
    const saved = s.snapshot.prepaymentEffects.reduce((sum, e) => sum + e.interestSaved, 0);
    expect(saved).toBe(s.snapshot.totals.interestSaved);
  });

  it('rejects future dates, overpayment, duplicates and closed loans', async () => {
    const id = await createLoan(ctx, loanInput());
    await expectError(recordPrepayment(ctx, prepay(id, { effectiveDate: '2025-04-11' })), 'FUTURE_DATE');
    await expectError(recordPrepayment(ctx, prepay(id, { amount: 20000001 })), 'OVERPAYMENT');
    await expectError(recordPrepayment(ctx, prepay(id, { effectiveDate: '2024-12-31' })), 'VALIDATION');
    await recordPrepayment(ctx, prepay(id, { reference: 'UTR9' }));
    await expectError(recordPrepayment(ctx, prepay(id, { reference: 'UTR9', amount: 100000 })), 'DUPLICATE_REFERENCE');
    await expectError(recordPrepayment(ctx, prepay(id)), 'POSSIBLE_DUPLICATE');
    await recordPrepayment(ctx, prepay(id), { allowPossibleDuplicate: true });
    expect((await getLoanState(ctx, id)).facts.prepayments).toHaveLength(2);
  });

  it('reports the max prepayment for a date', async () => {
    const id = await createLoan(ctx, loanInput());
    const s = await getLoanState(ctx, id);
    expect(maxPrepayment(s, '2025-01-05' as ISODate, '2025-04-10' as ISODate)).toBe(20000000);
  });
});

describe('loan closure', () => {
  it('forecloses with a final payment and can be reopened', async () => {
    const id = await createLoan(ctx, loanInput());
    for (const [seq, date] of [[1, '2025-02-05'], [2, '2025-03-05'], [3, '2025-04-05']] as const) {
      await recordPayment(ctx, { loanId: id, installmentSeq: seq, paidOn: date, amount: 832800, charges: 0, mode: 'auto_debit', reference: null, notes: null });
    }
    const s = await getLoanState(ctx, id);
    const max = maxPrepayment(s, '2025-04-10' as ISODate, '2025-04-10' as ISODate);
    expect(max).toBe(s.snapshot.schedule[2]!.closing);

    await expectError(
      closeLoan(ctx, { loanId: id, closedOn: '2025-04-10', kind: 'foreclosure', finalPayment: max + 1, fee: 0, mode: 'upi', reference: null, notes: null }),
      'OVERPAYMENT',
    );
    await closeLoan(ctx, { loanId: id, closedOn: '2025-04-10', kind: 'foreclosure', finalPayment: max, fee: 150000, mode: 'upi', reference: 'FC1', notes: null });
    const closed = await getLoanState(ctx, id);
    expect(closed.loan).toMatchObject({ status: 'closed', closedOn: '2025-04-10', closureKind: 'foreclosure' });
    expect(closed.snapshot.outstanding).toBe(0);
    expect(closed.snapshot.schedule.every((r) => r.dueDate <= '2025-04-10' || r.paidAmount > 0)).toBe(true);
    expect(closed.snapshot.totals.feesPaid).toBe(150000);
    expect(closed.snapshot.totals.interestSaved).toBeGreaterThan(0);
    const kinds = (await activitiesRepo.listForLoan(db, id)).map((a) => a.kind);
    expect(kinds).toEqual(expect.arrayContaining(['prepayment', 'loan_closed']));
    await expectError(recordPrepayment(ctx, prepay(id, { amount: 100 })), 'LOAN_NOT_ACTIVE');

    await reopenLoan(ctx, id);
    const reopened = await getLoanState(ctx, id);
    expect(reopened.loan.status).toBe('active');
    expect(reopened.snapshot.outstanding).toBe(0);
  });

  it('closes naturally without a payment', async () => {
    const id = await createLoan(ctx, loanInput());
    await closeLoan(ctx, { loanId: id, closedOn: '2025-04-01', kind: 'manual', finalPayment: 0, fee: 0, mode: 'other', reference: null, notes: 'Closed by lender' });
    const s = await getLoanState(ctx, id);
    expect(s.facts.prepayments).toHaveLength(0);
    expect(s.loan.status).toBe('closed');
    await expectError(
      closeLoan(ctx, { loanId: id, closedOn: '2025-04-01', kind: 'manual', finalPayment: 0, fee: 0, mode: 'other', reference: null, notes: null }),
      'LOAN_NOT_ACTIVE',
    );
  });
});

describe('balance corrections and terms changes', () => {
  it('follows the lender balance from the correction date', async () => {
    const id = await createLoan(ctx, loanInput());
    const s = await getLoanState(ctx, id);
    const calc = calculatedBalanceOn(s, '2025-03-05' as ISODate, '2025-04-10' as ISODate);
    // A fact dated on a due date belongs to the next cycle, so it sees the balance after EMI #2.
    expect(calc).toBe(s.snapshot.schedule[1]!.closing);

    const adj = await recordBalanceCorrection(ctx, {
      loanId: id,
      asOfDate: '2025-03-05',
      lenderBalance: calc + 50000,
      thenKeep: 'emi',
      source: 'app_screenshot',
      reason: null,
    });
    const after = await getLoanState(ctx, id);
    expect(after.snapshot.lastLenderCheckpoint).toEqual({ date: '2025-03-05', balance: calc + 50000 });
    expect(after.snapshot.adjustmentEffects[0]).toMatchObject({ calculatedBalance: calc, delta: 50000 });
    const row = await db.first<{ calculated_paise: number }>('SELECT calculated_paise FROM balance_adjustments WHERE id = ?', [adj]);
    expect(row?.calculated_paise).toBe(calc);

    await deleteBalanceCorrection(ctx, adj);
    const back = await getLoanState(ctx, id);
    expect(back.snapshot.lastLenderCheckpoint).toBeNull();
    expect(back.snapshot.totals.totalInterest).toBe(4983394);
  });

  it('applies a rate change and rejects an EMI below interest', async () => {
    const id = await createLoan(ctx, loanInput());
    await expectError(recordTermsChange(ctx, { loanId: id, effectiveDate: '2025-03-05', newRate: null, newEmi: 100000, reason: null }), 'VALIDATION');
    await expectError(recordTermsChange(ctx, { loanId: id, effectiveDate: '2025-03-05', newRate: null, newEmi: null, reason: null }), 'VALIDATION');
    await recordTermsChange(ctx, { loanId: id, effectiveDate: '2025-03-05', newRate: 2000, newEmi: null, reason: 'Repo rate hike' });
    const s = await getLoanState(ctx, id);
    expect(s.facts.termsChanges).toHaveLength(1);
    expect(s.snapshot.totals.totalInterest).toBeGreaterThan(4983394);
    expect((await activitiesRepo.listForLoan(db, id))[0]?.kind).toBe('terms_changed');
  });
});

describe('backup and restore', () => {
  it('round-trips all data and rejects foreign files', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, { loanId: id, installmentSeq: 1, paidOn: '2025-02-05', amount: 832800, charges: 0, mode: 'upi', reference: 'R1', notes: 'a, "quoted" note' });
    await recordPrepayment(ctx, prepay(id));
    const backup = await createBackup(ctx);
    const text = JSON.stringify(backup);

    const other = await openTestDatabase();
    const ctx2: ServiceContext = { db: other, now: () => clock, newId: () => `x-${++n}` };
    await createLoan(ctx2, loanInput({ name: 'Will be replaced' }));
    const parsed = await parseBackup(ctx2, text);
    const summary = await restoreBackup(ctx2, parsed);
    expect(summary).toMatchObject({ loans: 1, payments: 1, prepayments: 1 });

    const [a] = await listLoanStates(ctx);
    const [b, ...rest] = await listLoanStates(ctx2);
    expect(rest).toHaveLength(0);
    expect(b!.loan.name).toBe('Fibe');
    expect(b!.snapshot.totals).toEqual(a!.snapshot.totals);
    expect(b!.facts.payments[0]?.notes).toBe('a, "quoted" note');
    const installments = await other.first<{ n: number }>('SELECT COUNT(*) AS n FROM installments');
    expect(installments?.n).toBe(25);

    await expect(parseBackup(ctx2, 'nope')).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(parseBackup(ctx2, JSON.stringify({ app: 'other' }))).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(parseBackup(ctx2, JSON.stringify({ ...backup, schemaVersion: 99 }))).rejects.toThrow(/newer version/);
    other.close();
  });

  it('leaves data untouched when a restore fails midway', async () => {
    await createLoan(ctx, loanInput({ name: 'Keep me' }));
    const backup = await createBackup(ctx);
    const bad = { ...backup, tables: { ...backup.tables, emi_payments: [{ id: 'p', loan_id: 'missing-loan', installment_seq: 1 }] } };
    await expect(restoreBackup(ctx, bad)).rejects.toThrow();
    const states = await listLoanStates(ctx);
    expect(states.map((s) => s.loan.name)).toEqual(['Keep me']);
  });
});

describe('reminders', () => {
  const loan = {
    id: 'L1',
    name: 'Navi',
    status: 'active' as const,
    schedule: [
      { seq: 1, dueDate: '2025-04-05' as ISODate, dueAmount: 0 as Paise, status: 'paid' as const },
      { seq: 2, dueDate: '2025-04-08' as ISODate, dueAmount: 489600 as Paise, status: 'overdue' as const },
      { seq: 3, dueDate: '2025-05-12' as ISODate, dueAmount: 489600 as Paise, status: 'pending' as const },
      { seq: 4, dueDate: '2025-06-12' as ISODate, dueAmount: 489600 as Paise, status: 'pending' as const },
    ],
  };
  const now = new Date(2025, 3, 10, 9, 30);

  it('is empty when disabled', () => {
    expect(planReminders([loan], DEFAULT_REMINDERS, now, '2025-04-10' as ISODate)).toEqual([]);
  });

  it('plans future reminders for unpaid EMIs only, in time order', () => {
    const plan = planReminders([loan], { ...DEFAULT_REMINDERS, enabled: true }, now, '2025-04-10' as ISODate);
    expect(plan.map((p) => `${p.seq}:${p.kind}:${p.fireAt.getDate()}/${p.fireAt.getMonth() + 1}`)).toEqual([
      '2:overdue:11/4', // due 8 Apr: day+3 (11 Apr 9:00) still ahead; day+1 already passed
      '2:overdue:15/4',
      '3:d_minus_3:9/5',
      '3:d_minus_1:11/5',
      '3:due_day:12/5',
      '3:overdue:13/5',
      '3:overdue:15/5',
      '3:overdue:19/5',
    ]);
    expect(plan.every((p) => p.fireAt.getHours() === 9)).toBe(true);
    expect(plan[2]).toMatchObject({ title: 'Navi EMI due in 3 days', url: '/payment/new?loanId=L1&seq=3' });
    expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length);
  });

  it('respects per-kind toggles and skips inactive loans', () => {
    const plan = planReminders([loan, { ...loan, id: 'L2', status: 'closed' }], { ...DEFAULT_REMINDERS, enabled: true, overdue: false, threeDaysBefore: false }, now, '2025-04-10' as ISODate);
    expect(plan.map((p) => p.kind)).toEqual(['d_minus_1', 'due_day']);
  });
});

describe('reports and exports', () => {
  it('builds monthly outflow, CSVs and a PDF report', async () => {
    const id = await createLoan(ctx, loanInput({ name: 'Fibe, "personal"' }));
    await recordPayment(ctx, { loanId: id, installmentSeq: 1, paidOn: '2025-02-05', amount: 832800, charges: 50000, mode: 'upi', reference: '=cmd', notes: null });
    await recordPrepayment(ctx, prepay(id, { effectiveDate: '2025-03-10', fee: 11800 }));
    const states = await listLoanStates(ctx);

    const report = buildReport(states, '2025-04-10' as ISODate);
    expect(report.months).toHaveLength(12);
    expect(report.months.find((m) => m.month === '2025-02')).toMatchObject({ emi: 832800, charges: 50000, total: 882800 });
    expect(report.months.find((m) => m.month === '2025-03')).toMatchObject({ prepaid: 3000000, charges: 11800 });
    expect(report.totals.fees).toBe(61800);

    const pay = paymentsCsv(states);
    const lines = pay.trim().split('\r\n');
    expect(lines[0]).toBe('Date,Loan,Lender,Type,EMI #,Amount (INR),Charges (INR),Mode,Reference,Notes');
    expect(lines[1]).toBe('2025-03-10,"Fibe, ""personal""",Fibe,Prepayment (reduce tenure),,30000.00,118.00,UPI,,');
    expect(lines[2]).toBe(`2025-02-05,"Fibe, ""personal""",Fibe,EMI,1,8328.00,500.00,UPI,'=cmd,`);
    expect(loansCsv(states).split('\r\n')[1]).toMatch(/^"Fibe, ""personal""",Fibe,active,200000.00,18.00,reducing,8328.00,30,2025-01-05,/);
    expect(scheduleCsv(states[0]!).trim().split('\r\n').length).toBe(1 + states[0]!.snapshot.schedule.length);

    const html = reportHtml(states, null, '2025-04-10' as ISODate);
    expect(html).toContain('Fibe, &quot;personal&quot;');
    expect(html).toContain('Last 12 months');
    expect(csvCell('-12.5')).toBe('-12.5');
  });
});
