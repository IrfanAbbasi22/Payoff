import type { ScheduleRow } from '@/types/domain';
import { buildSchedule, replayLoan } from '@/lib/engine';
import { adjust, d, facts, prepay, rs, terms, termsChange } from '../../fixtures/loans';

/** Invariants every schedule must satisfy, whatever happened to the loan. */
function expectConsistent(rows: readonly ScheduleRow[] | ReturnType<typeof buildSchedule>['rows'], principal: number) {
  let expectedOpening = principal;
  let principalTotal = 0;
  let prepaidTotal = 0;
  let adjustmentTotal = 0;
  for (const row of rows) {
    expect(row.opening).toBe(expectedOpening);
    expect(row.closing).toBe(row.opening - row.prepaid + row.adjustment - row.principal);
    expect(row.emi).toBe(row.interest + row.principal);
    expect(Number.isInteger(row.interest)).toBe(true);
    expectedOpening = row.closing;
    principalTotal += row.principal;
    prepaidTotal += row.prepaid;
    adjustmentTotal += row.adjustment;
  }
  const last = rows[rows.length - 1]!;
  expect(last.closing).toBe(0);
  expect(last.isFinal).toBe(true);
  expect(principalTotal + prepaidTotal - adjustmentTotal).toBe(principal);
}

const sum = (rows: readonly { interest: number }[]) => rows.reduce((s, r) => s + r.interest, 0);

describe('reducing-balance schedule', () => {
  it('matches the independent reference to the paisa (₹2L, 18%, 30 months)', () => {
    const { rows, warnings } = buildSchedule(terms(), facts());
    expect(warnings).toEqual([]);
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({ seq: 1, dueDate: '2025-02-05', opening: 20000000, emi: 832800, interest: 300000, principal: 532800, closing: 19467200 });
    expect(sum(rows)).toBe(4983394);
    expect(rows[29]!.emi).toBe(832194);
    expect(rows[29]!.dueDate).toBe('2027-07-05');
    expectConsistent(rows, terms().principal);
  });

  it('handles a zero-interest loan', () => {
    const t = terms({ principal: rs(60000), annualRate: 0 as never, tenureMonths: 12, emi: rs(5000) });
    const { rows } = buildSchedule(t, facts());
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.interest === 0 && r.emi === 500000)).toBe(true);
    expectConsistent(rows, t.principal);
  });

  it('lets the final EMI absorb rounding', () => {
    const t = terms({ principal: rs(100000), annualRate: 1200 as never, tenureMonths: 12, emi: rs(8885) });
    const { rows } = buildSchedule(t, facts());
    expect(rows).toHaveLength(12);
    expect(sum(rows)).toBe(661846);
    expect(rows[11]!.emi).toBe(888346);
    expectConsistent(rows, t.principal);
  });

  it('settles at the agreed tenure even if the EMI is too small, and warns', () => {
    const t = terms({ emi: rs(8000) });
    const snap = replayLoan(t, facts(), d('2025-01-05'));
    expect(snap.schedule).toHaveLength(30);
    expect(snap.schedule[29]!.emi).toBeGreaterThan(rs(8000));
    expect(snap.warnings[0]).toMatchObject({ code: 'EMI_TERMS_MISMATCH' });
  });

  it('closes early when the lender EMI is larger than the terms imply (spec example ₹9,147)', () => {
    const snap = replayLoan(terms({ emi: rs(9147) }), facts(), d('2025-01-05'));
    expect(snap.schedule).toHaveLength(27);
    expect(snap.warnings[0]).toMatchObject({ code: 'EMI_TERMS_MISMATCH', expectedEmi: rs(8328), givenEmi: rs(9147) });
  });

  it('stops with a warning instead of looping when the EMI never covers interest', () => {
    const t = terms({ emi: rs(2000), tenureMonths: 480 });
    const { rows, warnings } = buildSchedule(t, facts());
    expect(warnings).toContainEqual({ code: 'EMI_BELOW_INTEREST', seq: 1 });
    expect(rows.length).toBe(1);
  });
});

describe('flat-rate schedule', () => {
  const flat = terms({ principal: rs(120000), annualRate: 1200 as never, interestType: 'flat', tenureMonths: 12, emi: rs(11200) });

  it('charges equal interest on the original principal every month', () => {
    const { rows } = buildSchedule(flat, facts());
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.interest === 120000 && r.principal === 1000000 && r.emi === 1120000)).toBe(true);
    expect(sum(rows)).toBe(1440000);
    expectConsistent(rows, flat.principal);
  });

  it('applies prepayments from the next cycle and labels them as estimates', () => {
    const { rows, warnings } = buildSchedule(flat, facts({ prepayments: [prepay('2025-03-20', 30000, 'reduce_tenure')] }));
    expect(warnings).toContainEqual({ code: 'FLAT_RATE_PREPAY_ESTIMATE' });
    // Paid in cycle 3 (5 Mar - 5 Apr), effective 5 Apr = start of cycle 4.
    expect(rows[2]!.prepaid).toBe(0);
    expect(rows[3]!.prepaid).toBe(3000000);
    // Interest after the prepayment is flat on the reduced principal ₹60,000 (₹90,000 - ₹30,000): ₹600/month.
    expect(rows[3]!.interest).toBe(60000);
    expectConsistent(rows, flat.principal);
  });
});

describe('prepayments on reducing loans', () => {
  // ₹1,00,000 at 12% for 12 months, EMI ₹8,885, disbursed 15 Jan 2024, EMIs on the 15th.
  const t = terms({
    principal: rs(100000),
    annualRate: 1200 as never,
    tenureMonths: 12,
    emi: rs(8885),
    emiDay: 15,
    startDate: d('2024-01-15'),
    firstEmiDate: d('2024-02-15'),
  });

  it('splits interest by days for a mid-cycle prepayment across the leap day (reduce tenure)', () => {
    // Cycle 2 runs 15 Feb - 15 Mar 2024 = 29 days; ₹20,000 prepaid on 1 Mar (15 days in).
    const { rows, prepaymentEffects } = buildSchedule(t, facts({ prepayments: [prepay('2024-03-01', 20000, 'reduce_tenure')] }));
    expect(rows[1]).toMatchObject({ seq: 2, opening: 9211500, prepaid: 2000000, interest: 82460, emi: 888500 });
    expect(rows).toHaveLength(10);
    expect(sum(rows)).toBe(459378);
    expect(rows[9]!.emi).toBe(462878);
    expect(prepaymentEffects[0]).toMatchObject({ seq: 2, principalBefore: 9211500, principalAfter: 7211500, emiBefore: 888500, emiAfter: 888500, remainingBefore: 11 });
    expectConsistent(rows, t.principal);
  });

  it('recomputes the EMI over the same remaining installments (reduce EMI)', () => {
    const { rows, prepaymentEffects } = buildSchedule(t, facts({ prepayments: [prepay('2024-03-01', 20000, 'reduce_emi')] }));
    expect(rows).toHaveLength(12);
    expect(rows[1]).toMatchObject({ emi: 695600, interest: 82460, closing: 6598360 });
    expect(rows[2]).toMatchObject({ emi: 695600, interest: 65984 });
    expect(sum(rows)).toBe(551281);
    expect(prepaymentEffects[0]).toMatchObject({ emiBefore: 888500, emiAfter: 695600, remainingBefore: 11, remainingAfter: 11 });
    expectConsistent(rows, t.principal);
  });

  it('applies from the next cycle when the lender does not accrue daily', () => {
    const { rows } = buildSchedule({ ...t, prepayAccrual: 'next_cycle' }, facts({ prepayments: [prepay('2024-03-01', 20000, 'reduce_tenure')] }));
    expect(rows[1]!.prepaid).toBe(0);
    expect(rows[1]!.interest).toBe(Math.round(9211500 * 0.01));
    expect(rows[2]!.prepaid).toBe(2000000);
    expectConsistent(rows, t.principal);
  });

  it('treats a prepayment on a due date as the start of the next cycle', () => {
    const { rows } = buildSchedule(t, facts({ prepayments: [prepay('2024-03-15', 20000, 'reduce_tenure')] }));
    expect(rows[1]!.prepaid).toBe(0);
    expect(rows[2]!.prepaid).toBe(2000000);
    // Whole cycle 3 is on the reduced balance.
    expect(rows[2]!.interest).toBe(Math.round((rows[2]!.opening - 2000000) * 0.01));
    expectConsistent(rows, t.principal);
  });

  it('stacks multiple prepayments without overwriting earlier ones', () => {
    const list = [prepay('2024-03-01', 20000, 'reduce_tenure'), prepay('2024-06-20', 10000, 'reduce_emi'), prepay('2024-06-20', 5000, 'reduce_tenure')];
    const snap = replayLoan(t, facts({ prepayments: list }), d('2024-12-31'));
    expect(snap.prepaymentEffects).toHaveLength(3);
    expect(snap.prepaymentEffects.map((e) => e.prepaymentId)).toEqual(list.map((p) => p.id));
    // Each prepayment's attributed saving is positive and they add up to the total.
    expect(snap.prepaymentEffects.every((e) => e.interestSaved > 0)).toBe(true);
    const parts = snap.prepaymentEffects.reduce((s, e) => s + e.interestSaved, 0);
    const without = replayLoan(t, facts(), d('2024-12-31'));
    expect(parts).toBe(without.totals.totalInterest - snap.totals.totalInterest);
    expect(snap.totals.interestSaved).toBe(parts);
    expectConsistent(snap.schedule, t.principal);
  });

  it('caps a prepayment at the outstanding balance and closes the loan', () => {
    const { rows, warnings } = buildSchedule(t, facts({ prepayments: [prepay('2024-03-01', 500000, 'reduce_tenure')] }));
    expect(warnings).toContainEqual(expect.objectContaining({ code: 'PREPAY_EXCEEDS_OUTSTANDING' }));
    expect(rows).toHaveLength(2);
    // Cycle 2 still owes 15 days of interest on the balance before the payoff.
    expect(rows[1]).toMatchObject({ prepaid: 9211500, principal: 0, closing: 0, isFinal: true });
    expect(rows[1]!.interest).toBe(Math.round((0.01 * 9211500 * 15) / 29));
    expectConsistent(rows, t.principal);
  });

  it('ignores facts after the loan has ended, with a warning', () => {
    const { warnings } = buildSchedule(t, facts({ prepayments: [prepay('2026-01-01', 1000, 'reduce_emi')] }));
    expect(warnings).toContainEqual(expect.objectContaining({ code: 'FACT_AFTER_LOAN_END' }));
  });
});

describe('lender balance corrections', () => {
  it('rebases the balance and keeps the EMI (tenure flexes)', () => {
    const t = terms();
    const base = buildSchedule(t, facts());
    const calc = base.rows[5]!.closing; // after EMI 6 on 5 Jul 2025
    const lender = calc + 50000; // lender says ₹500 more
    const { rows, adjustmentEffects } = buildSchedule(t, facts({ adjustments: [adjust('2025-07-05', lender / 100, 'emi')] }));
    expect(adjustmentEffects[0]).toMatchObject({ seq: 7, calculatedBalance: calc, lenderBalance: lender, delta: 50000 });
    expect(rows[6]!.opening).toBe(calc);
    expect(rows[6]!.adjustment).toBe(50000);
    expect(rows[6]!.emi).toBe(832800);
    expectConsistent(rows, t.principal);
  });

  it('rebases the balance and keeps the end date (EMI flexes)', () => {
    const t = terms();
    const { rows } = buildSchedule(t, facts({ adjustments: [adjust('2025-07-05', 150000, 'end_date')] }));
    expect(rows).toHaveLength(30);
    expect(rows[6]!.emi).toBeLessThan(832800);
    expectConsistent(rows, t.principal);
  });
});

describe('terms changes', () => {
  it('a rate change keeps the EMI and moves the end date', () => {
    const t = terms();
    const { rows } = buildSchedule(t, facts({ termsChanges: [termsChange('2025-06-05', { rate: 2000 })] }));
    // Cycle starting 5 Jun 2025 is installment 6 (due 5 Jul).
    expect(rows[4]!.interest).toBe(Math.round(rows[4]!.opening * 0.015));
    expect(rows[5]!.interest).toBe(Math.round((rows[5]!.opening * 2000) / 120000));
    expect(rows[5]!.emi).toBe(832800);
    expect(rows.length).toBeGreaterThan(30);
    expectConsistent(rows, t.principal);
  });

  it('a lender EMI change shortens the loan', () => {
    const t = terms();
    const { rows } = buildSchedule(t, facts({ termsChanges: [termsChange('2025-06-05', { emi: 10000 })] }));
    expect(rows[5]!.emi).toBe(1000000);
    expect(rows.length).toBeLessThan(30);
    expectConsistent(rows, t.principal);
  });
});

describe('broken-period interest', () => {
  // Disbursed 5 Jan 2024, first EMI 1 Mar 2024: regular cycle starts 1 Feb, so 27 extra days in a leap year.
  const t = terms({
    principal: rs(100000),
    annualRate: 1200 as never,
    tenureMonths: 12,
    emi: rs(8885),
    emiDay: 1,
    startDate: d('2024-01-05'),
    firstEmiDate: d('2024-03-01'),
  });

  it('adds it to the first EMI', () => {
    const { rows } = buildSchedule({ ...t, brokenPeriod: 'added_to_first_emi' }, facts());
    expect(rows[0]!.interest).toBe(100000 + 88525);
    expect(rows[0]!.emi).toBe(888500 + 88525);
    expect(rows[0]!.principal).toBe(788500);
    expectConsistent(rows, t.principal);
  });

  it('records it as upfront interest', () => {
    const snap = replayLoan({ ...t, brokenPeriod: 'paid_upfront' }, facts(), d('2024-01-05'));
    expect(snap.upfrontInterest).toBe(88525);
    expect(snap.schedule[0]!.emi).toBe(888500);
    expect(snap.totals.interestPaid).toBe(88525);
  });
});
