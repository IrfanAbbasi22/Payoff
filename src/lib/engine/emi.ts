import type { BasisPoints, EmiRounding, InterestType, Paise } from '@/types/domain';
import { asBasisPoints, asPaise, monthlyRate, roundEmi, roundPaise } from './money';

/**
 * Unrounded reducing-balance EMI in paise:
 *   EMI = P * r * (1 + r)^n / ((1 + r)^n - 1),  r = annual% / 12 / 100
 * Zero-rate loans are P / n.
 */
export function emiRaw(principal: number, r: number, n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`Tenure must be a positive integer, got ${n}`);
  if (principal <= 0) return 0;
  if (r === 0) return principal / n;
  const f = Math.pow(1 + r, n);
  return (principal * r * f) / (f - 1);
}

/**
 * Principal owed after the last paid EMI of a loan that is already running,
 * from what the lender's EMI calendar shows: `remaining` EMIs of `emi`, the
 * last of which is `lastEmi` (usually smaller after part-payments). It is the
 * present value of those EMIs at the monthly rate, so replaying it gives the
 * lender's schedule back:
 *   P = sum_{k=1..n-1} E / (1+r)^k + L / (1+r)^n
 */
export function runningLoanPrincipal(rate: BasisPoints | number, emi: number, remaining: number, lastEmi: number): Paise {
  if (!Number.isInteger(remaining) || remaining < 1) throw new RangeError(`EMIs left must be a positive integer, got ${remaining}`);
  const r = monthlyRate(rate);
  let pv = 0;
  let discount = 1;
  for (let k = 1; k <= remaining; k++) {
    discount /= 1 + r;
    pv += (k === remaining ? lastEmi : emi) * discount;
  }
  return asPaise(roundPaise(pv));
}

/** Flat-rate EMI: equal share of principal plus interest on the original principal every month. */
export function flatEmiRaw(principal: number, r: number, n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`Tenure must be a positive integer, got ${n}`);
  return principal / n + principal * r;
}

export function computeEmi(
  principal: Paise | number,
  rate: BasisPoints | number,
  n: number,
  rounding: EmiRounding,
  type: InterestType = 'reducing',
): Paise {
  const r = monthlyRate(rate);
  const raw = type === 'flat' ? flatEmiRaw(principal, r, n) : emiRaw(principal, r, n);
  return asPaise(roundEmi(raw, rounding));
}

/**
 * Number of installments needed to clear `principal` with a fixed `emi`
 * (reducing balance). The last installment is usually smaller.
 * Returns null when the EMI does not even cover the first month's interest.
 */
export function solveTenure(principal: number, r: number, emi: number): number | null {
  if (principal <= 0) return 0;
  if (emi <= 0) return null;
  if (r === 0) return Math.ceil(principal / emi - 1e-9);
  const interest = principal * r;
  if (emi <= interest) return null;
  const n = -Math.log(1 - interest / emi) / Math.log(1 + r);
  return Math.max(1, Math.ceil(n - 1e-9));
}

/** Flat-rate equivalent of solveTenure: interest per month is fixed at principal * r. */
export function solveFlatTenure(principal: number, r: number, emi: number): number | null {
  if (principal <= 0) return 0;
  const perMonthPrincipal = emi - Math.round(principal * r);
  if (perMonthPrincipal <= 0) return null;
  return Math.max(1, Math.ceil(principal / perMonthPrincipal - 1e-9));
}

/**
 * Annual rate (bp) at which a reducing-balance loan of `principal` over `n`
 * months has the given EMI. Used when the lender's EMI is trusted over the
 * advertised rate (fees deducted, GST, broken period). Returns null when no
 * rate in 0..100% fits.
 */
export function impliedRateBp(principal: number, emi: number, n: number): BasisPoints | null {
  if (principal <= 0 || emi <= 0 || n < 1) return null;
  if (emi * n < principal - 0.5) return null;
  let lo = 0;
  let hi = 10000;
  if (emiRaw(principal, monthlyRate(hi), n) < emi) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (emiRaw(principal, monthlyRate(mid), n) < emi) lo = mid;
    else hi = mid;
  }
  return asBasisPoints(Math.round((lo + hi) / 2));
}

export interface TermsCheck {
  expectedEmi: Paise;
  givenEmi: Paise;
  mismatch: boolean;
  /** Rate that makes the given EMI fit the principal and tenure (reducing loans only). */
  impliedRate: BasisPoints | null;
  /** Installments the given EMI actually needs at the stated rate. */
  installmentsAtGivenEmi: number | null;
}

/**
 * Compare a lender's EMI with the EMI the stated principal, rate and tenure
 * imply. A mismatch beyond ₹1 or 0.5% is flagged so the user can choose which
 * figure to trust instead of the app silently picking one.
 */
export function checkTerms(input: {
  principal: Paise;
  annualRate: BasisPoints;
  tenureMonths: number;
  emi: Paise;
  interestType: InterestType;
  emiRounding: EmiRounding;
}): TermsCheck {
  const expectedEmi = computeEmi(input.principal, input.annualRate, input.tenureMonths, input.emiRounding, input.interestType);
  const diff = Math.abs(expectedEmi - input.emi);
  const mismatch = diff > Math.max(100, expectedEmi * 0.005);
  const r = monthlyRate(input.annualRate);
  return {
    expectedEmi,
    givenEmi: input.emi,
    mismatch,
    impliedRate:
      input.interestType === 'reducing' ? impliedRateBp(input.principal, input.emi, input.tenureMonths) : null,
    installmentsAtGivenEmi:
      input.interestType === 'reducing'
        ? solveTenure(input.principal, r, input.emi)
        : solveFlatTenure(input.principal, r, input.emi),
  };
}
