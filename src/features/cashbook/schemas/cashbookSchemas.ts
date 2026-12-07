import { z } from 'zod';

import { isoDate, MAX_PAISE, optionalText, paise } from '@/utils/validation';

/** Service inputs: amounts in paise. */

export const businessInputSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60, 'Keep it under 60 characters'),
  openedOn: isoDate,
  /** Opening balance of the first cycle; may be negative. 0 means none. */
  openingBalance: z.number().int().min(-MAX_PAISE).max(MAX_PAISE),
});
export type BusinessInput = z.input<typeof businessInputSchema>;

export const entryFieldsSchema = z
  .object({
    kind: z.enum(['in', 'out']),
    entryDate: isoDate,
    amount: paise.positive('Must be more than zero').max(MAX_PAISE),
    label: z.string().trim().max(40, 'Keep it under 40 characters').nullable().transform((s) => (s ? s : null)),
    note: optionalText(200),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'out' && !v.label) ctx.addIssue({ code: 'custom', path: ['label'], message: 'Say what the expense was for' });
  });
export type EntryFields = z.input<typeof entryFieldsSchema>;
export type EntryInput = EntryFields & { cycleId: string };

export const cycleInputSchema = z.object({
  openedOn: isoDate,
  /** Opening balance set by the user; null to carry the previous cycle's balance. */
  openingOverride: z.number().int().min(-MAX_PAISE).max(MAX_PAISE).nullable(),
});
export type CycleInput = z.input<typeof cycleInputSchema>;
