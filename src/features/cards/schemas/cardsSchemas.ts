import { z } from 'zod';

import { MAX_PAISE, optionalText, paise } from '@/utils/validation';

/** A card as the service takes it: amounts already in paise. */
export const cardInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name').max(40, 'Keep it under 40 characters'),
    limit: paise.positive('Must be more than zero').max(MAX_PAISE).nullish(),
    outstanding: z.number().int().min(0, 'Cannot be negative').max(MAX_PAISE),
    notes: optionalText(200),
  })
  .superRefine((v, ctx) => {
    if (v.limit === null || v.limit === undefined) ctx.addIssue({ code: 'custom', path: ['limit'], message: 'Enter the total limit' });
  });

export type CardInput = z.input<typeof cardInputSchema>;
