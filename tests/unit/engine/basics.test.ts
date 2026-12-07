import {
  addMonthsClamped,
  checkTerms,
  computeEmi,
  daysBetween,
  dueDateFor,
  impliedRateBp,
  isoDate,
  monthlyRate,
  percentToBp,
  roundEmi,
  rupees,
  solveTenure,
  yearFraction,
} from '@/lib/engine';
import { bp, d, rs } from '../../fixtures/loans';

describe('money', () => {
  it('converts rupees to integer paise', () => {
    expect(rupees(8327.84)).toBe(832784);
    expect(rupees(0.1 + 0.2)).toBe(30);
  });
  it('rejects fractional paise', () => {
    expect(() => rupees(Number.NaN)).toThrow(RangeError);
  });
  it('converts percentages to basis points', () => {
    expect(percentToBp(18)).toBe(1800);
    expect(percentToBp(10.75)).toBe(1075);
    expect(() => percentToBp(120)).toThrow(RangeError);
  });
  it('rounds EMIs to the rupee or paisa', () => {
    expect(roundEmi(832783.77, 'rupee')).toBe(832800);
    expect(roundEmi(832749.99, 'rupee')).toBe(832700);
    expect(roundEmi(832783.5, 'paise')).toBe(832784);
  });
});

describe('dates', () => {
  it('validates ISO dates', () => {
    expect(() => isoDate('2025-02-29')).toThrow();
    expect(isoDate('2024-02-29')).toBe('2024-02-29');
    expect(() => isoDate('2025-13-01')).toThrow();
  });
  it('clamps EMI day 31 to month end and returns to 31 afterwards', () => {
    const first = d('2024-01-31');
    expect([1, 2, 3, 4, 5].map((s) => dueDateFor(first, 31, s))).toEqual([
      '2024-01-31',
      '2024-02-29',
      '2024-03-31',
      '2024-04-30',
      '2024-05-31',
    ]);
    expect(dueDateFor(d('2025-01-31'), 31, 2)).toBe('2025-02-28');
  });
  it('crosses year boundaries in both directions', () => {
    expect(addMonthsClamped(d('2025-11-05'), 3, 5)).toBe('2026-02-05');
    expect(addMonthsClamped(d('2025-01-05'), -1, 5)).toBe('2024-12-05');
  });
  it('counts days across a leap day', () => {
    expect(daysBetween(d('2024-02-15'), d('2024-03-15'))).toBe(29);
    expect(daysBetween(d('2025-02-15'), d('2025-03-15'))).toBe(28);
  });
  it('weights each day by its own year length', () => {
    expect(yearFraction(d('2024-01-01'), d('2025-01-01'))).toBeCloseTo(1, 12);
    expect(yearFraction(d('2024-12-31'), d('2025-01-02'))).toBeCloseTo(1 / 366 + 1 / 365, 12);
  });
});

describe('EMI formula', () => {
  it('matches the standard reducing-balance EMI', () => {
    // Golden values from an independent Decimal implementation.
    expect(computeEmi(rs(200000), bp(1800), 30, 'rupee')).toBe(rs(8328));
    expect(computeEmi(rs(1000000), bp(1000), 60, 'rupee')).toBe(rs(21247));
    expect(computeEmi(rs(100000), bp(1200), 12, 'rupee')).toBe(rs(8885));
  });
  it('handles zero-interest loans as principal / n', () => {
    expect(computeEmi(rs(60000), bp(0), 12, 'rupee')).toBe(rs(5000));
    expect(solveTenure(6000000, 0, 500000)).toBe(12);
  });
  it('computes flat-rate EMI on the original principal', () => {
    // ₹1,20,000 at 12% flat for 12 months: ₹10,000 principal + ₹1,200 interest.
    expect(computeEmi(rs(120000), bp(1200), 12, 'rupee', 'flat')).toBe(rs(11200));
  });
  it('solves the number of installments for a fixed EMI', () => {
    expect(solveTenure(17000000, monthlyRate(1800), 832800)).toBe(25);
    expect(solveTenure(20000000, monthlyRate(1800), 832800)).toBe(30);
  });
  it('returns null when the EMI does not cover interest', () => {
    expect(solveTenure(20000000, monthlyRate(1800), 300000)).toBeNull();
  });
  it('recovers the rate from principal, EMI and tenure', () => {
    expect(impliedRateBp(rs(200000), rs(8328), 30)).toBe(1800);
    expect(impliedRateBp(rs(100000), rs(1000), 12)).toBeNull();
  });
});

describe('checkTerms', () => {
  it('flags the spec example where ₹9,147 does not fit ₹2,00,000 at 18% over 30 months', () => {
    const check = checkTerms({
      principal: rs(200000),
      annualRate: bp(1800),
      tenureMonths: 30,
      emi: rs(9147),
      interestType: 'reducing',
      emiRounding: 'rupee',
    });
    expect(check.mismatch).toBe(true);
    expect(check.expectedEmi).toBe(rs(8328));
    expect(check.installmentsAtGivenEmi).toBe(27);
    expect(check.impliedRate).not.toBeNull();
    expect(check.impliedRate!).toBeGreaterThan(2400);
  });
  it('accepts a lender EMI within ₹1', () => {
    const check = checkTerms({
      principal: rs(200000),
      annualRate: bp(1800),
      tenureMonths: 30,
      emi: rs(8327),
      interestType: 'reducing',
      emiRounding: 'rupee',
    });
    expect(check.mismatch).toBe(false);
  });
});
