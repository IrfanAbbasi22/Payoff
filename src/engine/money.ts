import type { BasisPoints, EmiRounding, Paise } from '../domain/types';

/** Brand an integer number of paise. Throws on fractions, NaN or unsafe integers. */
export function asPaise(n: number): Paise {
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`Paise must be a safe integer, got ${n}`);
  }
  return n as Paise;
}

/** ₹ amount (may have up to 2 decimals) to paise. */
export function rupees(amount: number): Paise {
  return asPaise(Math.round(amount * 100));
}

export const ZERO = 0 as Paise;

export function sumPaise(values: readonly number[]): Paise {
  let total = 0;
  for (const v of values) total += v;
  return asPaise(total);
}

/** Round half away from zero to a whole number of paise. */
export function roundPaise(x: number): number {
  // Nudge by a tiny epsilon so values like 1234.4999999997 that are really .5 round up.
  const r = Math.round(Math.abs(x) + 1e-9);
  return x < 0 ? -r : r;
}

/** Round an EMI (in paise) the way lenders do: to the nearest rupee by default. */
export function roundEmi(rawPaise: number, mode: EmiRounding): number {
  if (mode === 'rupee') return roundPaise(rawPaise / 100) * 100;
  return roundPaise(rawPaise);
}

export function asBasisPoints(n: number): BasisPoints {
  if (!Number.isInteger(n) || n < 0 || n > 10000) {
    throw new RangeError(`Rate must be 0..10000 basis points, got ${n}`);
  }
  return n as BasisPoints;
}

/** 18 -> 1800 bp. Accepts up to two decimals (10.75%). */
export function percentToBp(percent: number): BasisPoints {
  return asBasisPoints(Math.round(percent * 100));
}

export function bpToPercent(bp: BasisPoints): number {
  return bp / 100;
}

/** Monthly rate as a fraction: 1800 bp -> 0.015. */
export function monthlyRate(bp: BasisPoints | number): number {
  return bp / 120000;
}

/** Daily rate as a fraction on an actual/365 (366 in leap years) basis. */
export function dailyRate(bp: BasisPoints | number, daysInYear: number): number {
  return bp / 10000 / daysInYear;
}
