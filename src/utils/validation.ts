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
export const optionalText = (max: number, message?: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullable()
    .transform((s) => (s ? s : null));

/** Notes keep their formatting as Markdown marks (utils/richText), and the marks count towards this. */
export const NOTES_MAX = 1000;
export const NOTES_TOO_LONG = 'Keep notes under 1,000 characters';
/** A note as a service takes it: blank is stored as null. */
export const optionalNotes = () => optionalText(NOTES_MAX, NOTES_TOO_LONG);
/** A note as a form holds it. */
export const notesField = () => z.string().max(NOTES_MAX, NOTES_TOO_LONG);

/** A rupee amount typed into a form field. */
export const rupeeField = (label: string, { allowZero = false } = {}) =>
  z.string().superRefine((s, ctx) => {
    const n = parseAmount(s);
    if (n === null) ctx.addIssue({ code: 'custom', message: `Enter ${label} in ₹` });
    else if (!allowZero && n <= 0) ctx.addIssue({ code: 'custom', message: `${label[0]!.toUpperCase()}${label.slice(1)} must be more than zero` });
  });
