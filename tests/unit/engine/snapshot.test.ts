import { replayLoan, summarizePortfolio } from '@/lib/engine';
import type { Loan } from '@/types/domain';
import { adjust, d, facts, pay, prepay, rs, terms } from '../../fixtures/loans';

const t = terms(); // ₹2L, 18%, 30 months, EMI ₹8,328, EMIs on the 5th from Feb 2025

describe('installment status', () => {
  it('never marks an EMI paid just because its due date passed', () => {
    const snap = replayLoan(t, facts(), d('2025-04-10'));
    expect(snap.schedule.slice(0, 3).map((r) => r.status)).toEqual(['overdue', 'overdue', 'overdue']);
    expect(snap.schedule[3]!.status).toBe('pending');
    expect(snap.schedule[0]!.pastDue).toBe(true);
  });

  it('marks paid only with a payment covering the EMI, and shows the rest for partial payments', () => {
    const snap = replayLoan(t, facts({ payments: [pay(1, '2025-02-05', 8328), pay(2, '2025-03-05', 5000)] }), d('2025-03-10'));
    expect(snap.schedule[0]).toMatchObject({ status: 'paid', paidAmount: rs(8328), dueAmount: 0 });
    expect(snap.schedule[1]).toMatchObject({ status: 'partial', paidAmount: rs(5000), dueAmount: rs(3328), pastDue: true });
  });

  it('a second payment completes a partial installment', () => {
    const snap = replayLoan(t, facts({ payments: [pay(2, '2025-03-05', 5000), pay(2, '2025-03-08', 3328)] }), d('2025-03-10'));
    expect(snap.schedule[1]!.status).toBe('paid');
  });

  it('warns about overpayment and unknown installments', () => {
    const snap = replayLoan(t, facts({ payments: [pay(1, '2025-02-05', 9000), pay(99, '2025-02-05', 100)] }), d('2025-02-10'));
    expect(snap.warnings).toContainEqual({ code: 'INSTALLMENT_OVERPAID', seq: 1, excess: rs(672) });
    expect(snap.warnings).toContainEqual(expect.objectContaining({ code: 'PAYMENT_FOR_UNKNOWN_INSTALLMENT', seq: 99 }));
  });
});

describe('outstanding principal', () => {
  it('drops by the principal part of each paid EMI', () => {
    const snap = replayLoan(t, facts({ payments: [pay(1, '2025-02-05', 8328), pay(2, '2025-03-05', 8328)] }), d('2025-03-10'));
    expect(snap.outstanding).toBe(snap.schedule[1]!.closing);
    expect(snap.totals.principalRepaid).toBe(t.principal - snap.outstanding);
    expect(snap.totals.interestPaid).toBe(snap.schedule[0]!.interest + snap.schedule[1]!.interest);
    expect(snap.remainingInstallments).toBe(28);
  });

  it('keeps unpaid principal owed when an EMI is missed', () => {
    const snap = replayLoan(t, facts({ payments: [pay(1, '2025-02-05', 8328)] }), d('2025-03-10'));
    expect(snap.outstanding).toBe(snap.schedule[0]!.closing);
  });

  it('applies partial payments to interest first', () => {
    const snap = replayLoan(t, facts({ payments: [pay(1, '2025-02-05', 5000)] }), d('2025-02-10'));
    // Interest ₹3,000 covered fully, ₹2,000 to principal.
    expect(snap.outstanding).toBe(rs(198000));
    expect(snap.totals.interestPaid).toBe(rs(3000));
  });

  it('reflects a prepayment immediately, mid-cycle', () => {
    const p = prepay('2025-02-20', 30000, 'reduce_tenure');
    const snap = replayLoan(t, facts({ payments: [pay(1, '2025-02-05', 8328)], prepayments: [p] }), d('2025-02-21'));
    expect(snap.outstanding).toBe(snap.schedule[0]!.closing - rs(30000));
    expect(snap.totals.prepaid).toBe(rs(30000));
  });

  it('trusts the lender figure and stops counting earlier unpaid EMIs after a correction', () => {
    const snap = replayLoan(t, facts({ adjustments: [adjust('2025-04-05', 185000, 'emi')] }), d('2025-04-06'));
    expect(snap.outstanding).toBe(rs(185000));
    expect(snap.lastLenderCheckpoint).toEqual({ date: '2025-04-05', balance: rs(185000) });
  });

  it('is zero and paid off once every EMI is paid', () => {
    const base = replayLoan(t, facts(), d('2025-01-05'));
    const payments = base.schedule.map((r) => pay(r.seq, r.dueDate, r.emi / 100));
    const snap = replayLoan(t, facts({ payments }), d('2027-08-01'));
    expect(snap.outstanding).toBe(0);
    expect(snap.isPaidOff).toBe(true);
    expect(snap.totals.interestPaid).toBe(snap.totals.totalInterest);
    expect(snap.totals.principalRepaid).toBe(t.principal);
  });
});

describe('totals', () => {
  it('keeps fees and charges out of principal', () => {
    const snap = replayLoan(
      t,
      facts({ payments: [pay(1, '2025-02-05', 8328, 590)], prepayments: [prepay('2025-02-20', 30000, 'reduce_emi', 1180)] }),
      d('2025-02-21'),
    );
    expect(snap.totals.feesPaid).toBe(rs(590 + 1180));
    expect(snap.totals.repaid).toBe(rs(8328 + 30000));
  });

  it('totalPayable equals principal plus total interest', () => {
    const snap = replayLoan(t, facts({ prepayments: [prepay('2025-05-01', 25000, 'reduce_tenure')] }), d('2025-05-02'));
    expect(snap.totals.totalPayable).toBe(t.principal + snap.totals.totalInterest);
  });
});

describe('portfolio summary', () => {
  const loan = (id: string, name: string, status: Loan['status'] = 'active'): Loan => ({
    ...t,
    id: id as Loan['id'],
    name,
    lender: name,
    category: 'personal',
    originalAmount: t.principal,
    status,
    closedOn: null,
    closureKind: null,
    notes: null,
    priorEmis: null,
  });

  it('adds up active loans for the dashboard', () => {
    const asOf = d('2025-03-10');
    const a = loan('a', 'Fibe');
    const b = { ...loan('b', 'Navi'), principal: rs(100000), emi: rs(5000), tenureMonths: 24, firstEmiDate: d('2025-02-12'), emiDay: 12 };
    const items = [
      { loan: a, snapshot: replayLoan(a, facts({ payments: [pay(1, '2025-02-05', 8328), pay(2, '2025-03-05', 8328)] }), asOf) },
      { loan: b, snapshot: replayLoan(b, facts({ payments: [pay(1, '2025-02-12', 5000)] }), asOf) },
    ];
    const s = summarizePortfolio(items, asOf);
    expect(s.activeLoans).toBe(2);
    expect(s.totalOutstanding).toBe(items[0]!.snapshot.outstanding + items[1]!.snapshot.outstanding);
    expect(s.thisMonth).toMatchObject({ month: '2025-03', paidCount: 1, pendingCount: 1, total: rs(8328 + 5000), remaining: rs(5000) });
    expect(s.upcoming[0]).toMatchObject({ loanName: 'Navi' });
    expect(s.upcoming[0]!.row.dueDate).toBe('2025-03-12');
    expect(s.distribution[0]!.name).toBe('Fibe');
    expect(s.repaymentProgress).toBeGreaterThan(0);
    expect(s.repaymentProgress).toBeLessThan(1);
  });

  it('excludes closed loans from commitments but keeps their history', () => {
    const asOf = d('2025-03-10');
    const closed = loan('c', 'HDFC', 'closed');
    const snap = replayLoan(closed, facts({ payments: [pay(1, '2025-02-05', 8328)] }), asOf);
    const s = summarizePortfolio([{ loan: closed, snapshot: snap }], asOf);
    expect(s.activeLoans).toBe(0);
    expect(s.monthlyEmiCommitment).toBe(0);
    expect(s.totalRepaid).toBe(rs(8328));
  });
});
