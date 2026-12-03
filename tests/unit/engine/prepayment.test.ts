import { comparePrepayment, simulatePrepayment } from '@/lib/engine';
import { d, facts, prepay, rs, terms } from '../../fixtures/loans';

describe('prepayment simulator (spec example, corrected EMI)', () => {
  // ₹2,00,000 outstanding, 18%, 30 months left, EMI ₹8,328, prepay ₹30,000 now.
  const impact = simulatePrepayment({
    outstanding: rs(200000),
    annualRate: 1800 as never,
    emi: rs(8328),
    remainingMonths: 30,
    prepayment: rs(30000),
    nextDueDate: d('2026-01-05'),
  });

  it('shows the current position', () => {
    expect(impact.before).toMatchObject({ outstanding: rs(200000), emi: rs(8328), remainingInstallments: 30, closeDate: '2028-06-05' });
    expect(impact.before.interestRemaining).toBe(4983394);
  });

  it('reduce EMI keeps the tenure and lowers the EMI', () => {
    expect(impact.reduceEmi).toMatchObject({
      outstandingAfter: rs(170000),
      emi: rs(7079),
      emiSavedPerMonth: rs(1249),
      remainingInstallments: 30,
      installmentsSaved: 0,
      closeDate: '2028-06-05',
      interestRemaining: 4235732,
      interestSaved: 4983394 - 4235732,
    });
  });

  it('reduce tenure keeps the EMI and ends 5 installments earlier', () => {
    expect(impact.reduceTenure).toMatchObject({
      outstandingAfter: rs(170000),
      emi: rs(8328),
      emiSavedPerMonth: 0,
      remainingInstallments: 25,
      installmentsSaved: 5,
      closeDate: '2028-01-05',
      lastEmi: 462386,
      interestRemaining: 3449586,
      interestSaved: 4983394 - 3449586,
    });
  });

  it('reduce tenure saves more interest here', () => {
    expect(impact.reduceTenure.interestSaved).toBeGreaterThan(impact.reduceEmi.interestSaved);
  });

  it('nets out fees', () => {
    const withFee = simulatePrepayment({
      outstanding: rs(200000),
      annualRate: 1800 as never,
      emi: rs(8328),
      remainingMonths: 30,
      prepayment: rs(30000),
      fee: rs(1180),
      nextDueDate: d('2026-01-05'),
    });
    expect(withFee.netBenefit.reduceTenure).toBe(withFee.reduceTenure.interestSaved - rs(1180));
  });
});

describe('comparePrepayment on a stored loan', () => {
  it('does not modify the facts it was given', () => {
    const f = facts({ prepayments: [prepay('2025-03-01', 10000, 'reduce_emi')] });
    const before = JSON.stringify(f);
    const impact = comparePrepayment(terms(), f, { effectiveDate: d('2025-06-01'), amount: rs(20000) }, d('2025-06-01'));
    expect(JSON.stringify(f)).toBe(before);
    expect(impact.reduceEmi.outstandingAfter).toBe(impact.before.outstanding - rs(20000));
    expect(impact.reduceTenure.interestSaved).toBeGreaterThan(0);
  });
});
