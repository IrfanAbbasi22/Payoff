import { runningLoanPrincipal } from '@/lib/engine/emi';
import { replayLoan } from '@/lib/engine/snapshot';
import { d, facts, rs, terms } from '../../fixtures/loans';

// Navi cash loan as the lender showed it on 7 Dec 2026: 6 of 15 EMIs paid,
// EMI ₹3,640, next on 4 Jan 2027, last ₹2,475 on 4 Sep 2027, 29.96% p.a.
const navi = () =>
  terms({
    principal: runningLoanPrincipal(2996, rs(3640), 9, rs(2475)),
    annualRate: 2996 as never,
    tenureMonths: 9,
    emi: rs(3640),
    emiDay: 4,
    startDate: d('2026-12-04'),
    firstEmiDate: d('2027-01-04'),
    priorEmis: 6,
  });

describe('running loans', () => {
  test('navi running loan matches the lender', () => {
    expect(runningLoanPrincipal(2996, rs(3640), 9, rs(2475))).toBe(2808539);

    const snap = replayLoan(navi(), facts(), d('2026-12-07'));
    expect(snap.schedule).toHaveLength(9);
    for (const row of snap.schedule.slice(0, 8)) expect(row.emi).toBe(rs(3640));
    const last = snap.schedule[8]!;
    expect(last.dueDate).toBe('2027-09-04');
    expect(Math.abs(last.emi - rs(2475))).toBeLessThanOrEqual(1);
    expect(snap.schedule.map((r) => r.number)).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(snap.priorEmis).toBe(6);
    expect(snap.outstanding).toBe(2808539);
    expect(snap.warnings.some((w) => w.code === 'EMI_TERMS_MISMATCH')).toBe(false);
  });

  test('equal EMIs when last EMI is the EMI', () => {
    const principal = runningLoanPrincipal(1800, rs(5000), 12, rs(5000));
    const snap = replayLoan(terms({ principal, tenureMonths: 12, emi: rs(5000), priorEmis: 3 }), facts(), d('2025-01-05'));
    expect(snap.schedule).toHaveLength(12);
    expect(Math.abs(snap.schedule[11]!.emi - rs(5000))).toBeLessThanOrEqual(100);
  });

  test('zero rate', () => {
    expect(runningLoanPrincipal(0, rs(1000), 3, rs(500))).toBe(rs(2500));
  });

  test('regular loans unchanged', () => {
    const snap = replayLoan(terms(), facts(), d('2025-01-05'));
    expect(snap.priorEmis).toBe(0);
    expect(snap.schedule.every((r) => r.number === r.seq)).toBe(true);
    const off = replayLoan(terms({ emi: rs(9000) }), facts(), d('2025-01-05'));
    expect(off.warnings.some((w) => w.code === 'EMI_TERMS_MISMATCH')).toBe(true);
  });
});
