import { activitiesRepo } from '@/lib/db/queries/activities';
import { DEFAULT_SETTINGS, settingsRepo } from '@/lib/db/queries/settings';
import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import type { LoanInput } from '@/features/loans/schemas/loanSchemas';
import type { PaymentInput } from '@/features/payments/schemas/paymentSchemas';
import { createLoan, deleteLoan, getLoanState, listLoanStates, setArchived, updateLoan } from '@/features/loans/services/loanService';
import { deletePayment, markPastEmisPaid, recordPayment, updatePayment } from '@/features/payments/services/paymentService';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';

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

const loanInput = (over: Partial<LoanInput> = {}): LoanInput => ({
  name: 'Fibe',
  lender: 'Fibe (EarlySalary)',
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

const payment = (loanId: string, over: Partial<PaymentInput> = {}): PaymentInput => ({
  loanId,
  installmentSeq: 1,
  paidOn: '2025-02-05',
  amount: 832800,
  charges: 0,
  mode: 'auto_debit',
  reference: null,
  notes: null,
  ...over,
});

async function expectError(p: Promise<unknown>, code: ServiceError['code']) {
  await expect(p).rejects.toMatchObject({ name: 'ServiceError', code });
}

describe('migrations', () => {
  it('creates the schema at the latest version', async () => {
    const v = await db.first<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(10);
    const tables = await db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
    expect(tables.map((t) => t.name)).toEqual(
      expect.arrayContaining(['loans', 'installments', 'emi_payments', 'prepayments', 'balance_adjustments', 'terms_changes', 'loan_activities', 'app_settings']),
    );
  });

  it('enforces money constraints in the database itself', async () => {
    const id = await createLoan(ctx, loanInput());
    await expect(
      db.run(
        `INSERT INTO emi_payments (id, loan_id, installment_seq, paid_on, amount_paise, charges_paise, mode, created_at, updated_at)
         VALUES ('x', ?, 1, '2025-02-05', -5, 0, 'upi', 'now', 'now')`,
        [id],
      ),
    ).rejects.toThrow();
  });
});

describe('loans', () => {
  it('creates a loan, projects its schedule and logs the activity', async () => {
    const id = await createLoan(ctx, loanInput());
    const state = await getLoanState(ctx, id);
    expect(state.loan.name).toBe('Fibe');
    expect(state.snapshot.schedule).toHaveLength(30);
    const stored = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM installments WHERE loan_id = ?', [id]);
    expect(stored?.n).toBe(30);
    const acts = await activitiesRepo.listForLoan(db, id);
    expect(acts[0]).toMatchObject({ kind: 'loan_created', summary: 'Loan of ₹2,00,000 at 18.00% for 30 months' });
  });

  it('rejects invalid terms with field messages', async () => {
    await expectError(createLoan(ctx, loanInput({ firstEmiDate: '2024-12-05' })), 'VALIDATION');
    await expectError(createLoan(ctx, loanInput({ emi: 200000 })), 'VALIDATION'); // ₹2,000 < interest
    await expectError(createLoan(ctx, loanInput({ emiDay: 9 })), 'VALIDATION'); // first EMI is on the 5th
    expect(await listLoanStates(ctx)).toHaveLength(0);
  });

  it('accepts EMI day 31 with a first EMI on 28 Feb', async () => {
    const id = await createLoan(ctx, loanInput({ emiDay: 31, startDate: '2025-01-31', firstEmiDate: '2025-02-28' }));
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule.slice(0, 3).map((r) => r.dueDate)).toEqual(['2025-02-28', '2025-03-31', '2025-04-30']);
  });

  it('editing terms recalculates and records what changed', async () => {
    const id = await createLoan(ctx, loanInput());
    await updateLoan(ctx, id, loanInput({ emi: 900000 }));
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule.length).toBeLessThan(30);
    const acts = await activitiesRepo.listForLoan(db, id);
    expect(acts.map((a) => a.kind)).toContain('emi_changed');
    const change = acts.find((a) => a.kind === 'emi_changed')!;
    expect(change.payload).toEqual({ emi: { from: 832800, to: 900000 } });
  });

  it('archives and restores without losing data', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, payment(id));
    await setArchived(ctx, id, true);
    expect((await getLoanState(ctx, id)).loan.status).toBe('archived');
    await setArchived(ctx, id, false);
    const s = await getLoanState(ctx, id);
    expect(s.loan.status).toBe('active');
    expect(s.facts.payments).toHaveLength(1);
  });

  it('delete removes the loan and everything recorded against it', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, payment(id));
    await deleteLoan(ctx, id);
    expect(await listLoanStates(ctx)).toHaveLength(0);
    const left = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM emi_payments');
    expect(left?.n).toBe(0);
  });
});

describe('EMI payments', () => {
  it('records a full payment, marks the EMI paid and lowers the outstanding', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, payment(id));
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule[0]!.status).toBe('paid');
    expect(s.snapshot.schedule[1]!.status).toBe('overdue'); // 5 Mar, unpaid, today is 10 Apr
    // EMIs 2 and 3 are unpaid, so only EMI 1's principal has come off.
    expect(s.snapshot.outstanding).toBe(20000000 - 532800);
    const acts = await activitiesRepo.listForLoan(db, id);
    expect(acts[0]).toMatchObject({ kind: 'emi_paid', summary: 'EMI #1 paid: ₹8,328' });
  });

  it('supports partial payments and then the remainder', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, payment(id, { amount: 500000 }));
    let s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule[0]).toMatchObject({ status: 'partial', dueAmount: 332800 });
    await recordPayment(ctx, payment(id, { amount: 332800, paidOn: '2025-02-07' }));
    s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule[0]!.status).toBe('paid');
    const kinds = (await activitiesRepo.listForLoan(db, id)).map((a) => a.kind);
    expect(kinds).toEqual(expect.arrayContaining(['emi_partial', 'emi_paid']));
  });

  it('blocks paying more than is due and points to prepayment', async () => {
    const id = await createLoan(ctx, loanInput());
    await expectError(recordPayment(ctx, payment(id, { amount: 900000 })), 'OVERPAYMENT');
    await recordPayment(ctx, payment(id));
    await expectError(recordPayment(ctx, payment(id, { amount: 100, paidOn: '2025-02-06' })), 'OVERPAYMENT');
  });

  it('blocks duplicates by reference and warns on same date and amount', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, payment(id, { amount: 400000, reference: 'UTR123' }));
    await expectError(recordPayment(ctx, payment(id, { amount: 1000, reference: 'UTR123', paidOn: '2025-02-06' })), 'DUPLICATE_REFERENCE');
    await expectError(recordPayment(ctx, payment(id, { amount: 400000 })), 'POSSIBLE_DUPLICATE');
    await recordPayment(ctx, payment(id, { amount: 400000 }), { allowPossibleDuplicate: true });
    expect((await getLoanState(ctx, id)).facts.payments).toHaveLength(2);
  });

  it('rejects future dates, unknown installments and inactive loans', async () => {
    const id = await createLoan(ctx, loanInput());
    await expectError(recordPayment(ctx, payment(id, { paidOn: '2025-05-01' })), 'FUTURE_DATE');
    await expectError(recordPayment(ctx, payment(id, { installmentSeq: 31 })), 'UNKNOWN_INSTALLMENT');
    await setArchived(ctx, id, true);
    await expectError(recordPayment(ctx, payment(id)), 'LOAN_NOT_ACTIVE');
  });

  it('edits keep history in the activity log', async () => {
    const id = await createLoan(ctx, loanInput());
    const pid = await recordPayment(ctx, payment(id, { amount: 500000 }));
    await updatePayment(ctx, pid, payment(id, { amount: 832800 }));
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule[0]!.status).toBe('paid');
    const edit = (await activitiesRepo.listForLoan(db, id)).find((a) => a.kind === 'payment_edited')!;
    expect(edit.payload).toMatchObject({ before: { amount: 500000 }, after: { amount: 832800 } });
  });

  it('deleting is a soft delete and reverts the EMI status', async () => {
    const id = await createLoan(ctx, loanInput());
    const pid = await recordPayment(ctx, payment(id));
    await deletePayment(ctx, pid);
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule[0]!.status).toBe('overdue');
    const row = await db.first<{ deleted_at: string | null }>('SELECT deleted_at FROM emi_payments WHERE id = ?', [pid]);
    expect(row?.deleted_at).not.toBeNull();
  });

  it('rolls back the whole write if anything inside the transaction fails', async () => {
    const id = await createLoan(ctx, loanInput());
    const failing: ServiceContext = {
      ...ctx,
      newId: (() => {
        let calls = 0;
        // The second id (the activity row) collides with the first, so the insert fails mid-transaction.
        return () => (++calls <= 2 ? 'same-id' : `id-${++n}`);
      })(),
    };
    await db.run(
      `INSERT INTO loan_activities (id, loan_id, kind, occurred_on, summary, created_at) VALUES ('same-id', ?, 'loan_edited', '2025-01-01', 'x', 'now')`,
      [id],
    );
    await expect(recordPayment(failing, payment(id))).rejects.toThrow();
    expect((await getLoanState(ctx, id)).facts.payments).toHaveLength(0);
  });
});

describe('settings', () => {
  it('stores preferences with defaults', async () => {
    expect(await settingsRepo.load(db)).toEqual(DEFAULT_SETTINGS);
    await settingsRepo.set(db, 'theme', 'dark');
    expect((await settingsRepo.load(db)).theme).toBe('dark');
    // A partial reminders object (e.g. from an older version) is filled with defaults.
    await db.run("INSERT INTO app_settings (key, value_json) VALUES ('reminders', '{\"enabled\":true}')");
    expect((await settingsRepo.load(db)).reminders).toEqual({ ...DEFAULT_SETTINGS.reminders, enabled: true });
  });
});

describe('bulk backfill', () => {
  it('marks every unpaid past EMI as paid on its due date, leaving partial ones alone', async () => {
    const id = await createLoan(ctx, loanInput());
    await recordPayment(ctx, payment(id, { installmentSeq: 2, paidOn: '2025-03-05', amount: 100000 }));
    const count = await markPastEmisPaid(ctx, id);
    expect(count).toBe(2); // EMIs 1 and 3 (5 Feb, 5 Apr); EMI 2 is partial
    const s = await getLoanState(ctx, id);
    expect(s.snapshot.schedule.slice(0, 4).map((r) => r.status)).toEqual(['paid', 'partial', 'paid', 'pending']);
    expect(s.facts.payments.find((p) => p.installmentSeq === 3)?.paidOn).toBe('2025-04-05');
  });
});
