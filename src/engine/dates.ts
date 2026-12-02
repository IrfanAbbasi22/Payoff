import type { ISODate } from '../domain/types';

/**
 * Calendar-date helpers. Financial dates carry no time or time zone, so all
 * arithmetic is done on day numbers derived with Date.UTC, which avoids
 * daylight-saving and local-offset bugs.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface DateParts {
  y: number;
  m: number; // 1..12
  d: number; // 1..31
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  return [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;
}

export function isValidISODate(s: string): boolean {
  const match = ISO_RE.exec(s);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** Validate and brand a `YYYY-MM-DD` string. */
export function isoDate(s: string): ISODate {
  if (!isValidISODate(s)) throw new RangeError(`Invalid ISO date: ${s}`);
  return s as ISODate;
}

export function parts(date: ISODate): DateParts {
  return {
    y: Number(date.slice(0, 4)),
    m: Number(date.slice(5, 7)),
    d: Number(date.slice(8, 10)),
  };
}

export function fromParts(y: number, m: number, d: number): ISODate {
  return isoDate(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
}

export function toDayNumber(date: ISODate): number {
  const { y, m, d } = parts(date);
  return Date.UTC(y, m - 1, d) / MS_PER_DAY;
}

export function fromDayNumber(n: number): ISODate {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10) as ISODate;
}

/** Whole days from a to b (negative if b is earlier). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return toDayNumber(b) - toDayNumber(a);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** ISO strings compare correctly as plain strings. */
export function compareDates(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b;
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b;
}

/**
 * Move `months` calendar months from `base` and land on `day`, clamped to the
 * month's last day: day 31 gives 28/29 Feb and 30 Apr, and returns to 31 in
 * months that have it.
 */
export function addMonthsClamped(base: ISODate, months: number, day: number): ISODate {
  const { y, m } = parts(base);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return fromParts(ny, nm, Math.min(day, daysInMonth(ny, nm)));
}

/** Due date of installment `seq` (1-based). Installment 1 is exactly `firstEmiDate`. */
export function dueDateFor(firstEmiDate: ISODate, emiDay: number, seq: number): ISODate {
  if (seq === 1) return firstEmiDate;
  return addMonthsClamped(firstEmiDate, seq - 1, emiDay);
}

/** 'YYYY-MM' month key of a date. */
export function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}

/** Days in the year a date falls in: 365 or 366. */
export function daysInYearOf(date: ISODate): number {
  return isLeapYear(parts(date).y) ? 366 : 365;
}

/**
 * Sum of per-day weights between a (inclusive) and b (exclusive) where each
 * day counts 1/365 or 1/366 depending on its year. Used for broken-period
 * interest so a period crossing 29 Feb or a new year is handled exactly.
 */
export function yearFraction(a: ISODate, b: ISODate): number {
  if (b <= a) return -yearFraction(b, a);
  let total = 0;
  let cursor = a;
  while (cursor < b) {
    const { y } = parts(cursor);
    const yearEnd = fromParts(y + 1, 1, 1);
    const segmentEnd = yearEnd < b ? yearEnd : b;
    total += daysBetween(cursor, segmentEnd) / (isLeapYear(y) ? 366 : 365);
    cursor = segmentEnd;
  }
  return total;
}
