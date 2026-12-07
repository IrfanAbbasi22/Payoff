import { format as formatDateFns } from 'date-fns';

import type { ISODate } from '@/types/domain';
import { parts } from '@/lib/engine/dates';

/** Indian digit grouping: 1234567 -> "12,34,567". */
function groupIndian(integer: string): string {
  if (integer.length <= 3) return integer;
  const last3 = integer.slice(-3);
  const rest = integer.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`;
}

export interface MoneyFormat {
  /** Show paise (default: only when non-zero). */
  decimals?: 'auto' | 'always' | 'never';
  /** Prefix "+" for positive values. */
  signed?: boolean;
  symbol?: boolean;
}

/** Format paise as ₹ with Indian grouping: 20000000 -> "₹2,00,000". */
export function formatINR(paise: number, opts: MoneyFormat = {}): string {
  const { decimals = 'auto', signed = false, symbol = true } = opts;
  const negative = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const fraction = abs % 100;
  let text = groupIndian(String(rupees));
  if (decimals === 'always' || (decimals === 'auto' && fraction !== 0)) text += `.${String(fraction).padStart(2, '0')}`;
  if (decimals === 'never' && fraction >= 50) text = groupIndian(String(rupees + 1));
  const sign = negative ? '−' : signed && paise > 0 ? '+' : '';
  return `${sign}${symbol ? '₹' : ''}${text}`;
}

/** Compact form for charts and tight spaces: ₹2.4L, ₹1.2Cr, ₹8.3K. */
export function formatINRCompact(paise: number): string {
  const rupees = paise / 100;
  const abs = Math.abs(rupees);
  const sign = rupees < 0 ? '−' : '';
  const trim = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1)).replace(/\.0$/, '');
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`;
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`;
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

export function formatPercentBp(bp: number): string {
  return `${(bp / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
}

let defaultDatePattern = 'dd MMM yyyy';

/** Set the app-wide date format chosen in Settings. */
export function setDefaultDateFormat(pattern: string): void {
  defaultDatePattern = pattern;
}

/** Format a calendar date without time-zone shifts. */
export function formatDate(date: ISODate | string, pattern = defaultDatePattern): string {
  const { y, m, d } = parts(date as ISODate);
  return formatDateFns(new Date(y, m - 1, d), pattern);
}

export function formatMonth(date: ISODate | string): string {
  return formatDate(date, 'MMM yyyy');
}

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Due today", "Due in 3 days", "4 days overdue". */
export function relativeDue(due: ISODate, today: ISODate): string {
  const ms = Date.UTC(...ymd(due)) - Date.UTC(...ymd(today));
  const days = Math.round(ms / 86_400_000);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Due in ${days} days`;
  return `${pluralize(-days, 'day')} overdue`;
}

function ymd(date: ISODate): [number, number, number] {
  const { y, m, d } = parts(date);
  return [y, m - 1, d];
}

/** Months as "2 yrs 6 mos". */
export function formatMonths(n: number): string {
  if (n <= 0) return '0 months';
  const years = Math.floor(n / 12);
  const months = n % 12;
  if (years === 0) return pluralize(months, 'month');
  if (months === 0) return pluralize(years, 'year');
  return `${pluralize(years, 'yr')} ${pluralize(months, 'mo')}`;
}
