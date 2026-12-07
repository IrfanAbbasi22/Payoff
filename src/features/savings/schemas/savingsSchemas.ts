import { z } from 'zod';

import { isoDate, MAX_PAISE, optionalText, paise } from '@/utils/validation';

export const nameSchema = z.string().trim().min(1, 'Enter a name').max(40, 'Keep it under 40 characters');

const side = z.object({ personId: z.string().min(1), placeId: z.string().min(1) });
export type Side = z.infer<typeof side>;

const common = {
  entryDate: isoDate,
  amount: paise.positive('Must be more than zero').max(MAX_PAISE),
  note: optionalText(200),
};

/** Add money or take out: whose money, where, when, how much. */
export const plainEntrySchema = side.extend(common);
export type PlainEntryInput = z.input<typeof plainEntrySchema>;

/** Move money from one person and place to another. */
export const moveSchema = z
  .object({ from: side, to: side, ...common })
  .refine((v) => v.from.personId !== v.to.personId || v.from.placeId !== v.to.placeId, {
    path: ['to'],
    message: 'Choose a different person or place to move to',
  });
export type MoveInput = z.input<typeof moveSchema>;
