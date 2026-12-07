import { z } from 'zod';

import { isValidISODate } from '@/lib/engine/dates';
import { parseAmount } from './parse';

/**
 * Field types shared by the feature schemas (features/<name>/schemas).
 *
 * Service-level inputs hold numbers already in paise / basis points; services
 * validate with them so no page can bypass the rules. Form schemas hold what
 * the inputs hold (strings) and convert them.
 */

export const isoDate = z.string().refine(isValidISODate, 'Enter a valid date');
export const paise = z.number().int().nonnegative();
export const MAX_PAISE = 100_000_000_00; // ₹10 crore, far above any personal loan

/** Free text that is stored as null when left blank. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((s) => (s ? s : null));

/** A rupee amount typed into a form field. */
export const rupeeField = (label: string, { allowZero = false } = {}) =>
  z.string().superRefine((s, ctx) => {
    const n = parseAmount(s);
    if (n === null) ctx.addIssue({ code: 'custom', message: `Enter ${label} in ₹` });
    else if (!allowZero && n <= 0) ctx.addIssue({ code: 'custom', message: `${label[0]!.toUpperCase()}${label.slice(1)} must be more than zero` });
  });
