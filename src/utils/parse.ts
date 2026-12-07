import type { Paise } from '@/types/domain';

/**
 * Lenient parsing of what people type into money / rate fields:
 * "2,00,000", "₹ 8,328.50", "18", "10.75%".
 */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[₹,\s]/g, '');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Like parseAmount, but a leading minus ("-493", "−493", "₹ -1,234.50") gives a negative number. */
export function parseSignedAmount(text: string): number | null {
  const cleaned = text.replace(/[₹,\s]/g, '').replace(/^[−–]/, '-');
  const negative = cleaned.startsWith('-');
  const value = parseAmount(negative ? cleaned.slice(1) : cleaned);
  if (value === null) return null;
  return negative ? -value : value;
}

export function parsePercent(text: string): number | null {
  const cleaned = text.replace(/[%\s]/g, '');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export function parseInteger(text: string): number | null {
  const cleaned = text.replace(/[\s,]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** A typed rupee amount ("8,328.50") in paise; blank or invalid is 0. */
export const toPaise = (s: string): Paise => Math.round((parseAmount(s) ?? 0) * 100) as Paise;
