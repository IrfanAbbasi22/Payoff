import { z } from 'zod';

import { MAX_TARGET_PAISE, validatePlan } from '@/lib/engine/targets';
import type { ISODate } from '@/types/domain';
import { TARGET_ICONS } from '@/types/targets';
import { NOTE_COLORS } from '@/types/notes';
import { isoDate, optionalNotes, optionalText, paise } from '@/utils/validation';

const money = paise.positive('Must be more than zero').max(MAX_TARGET_PAISE, 'That is more than ₹10 crore');

/** A target as the service takes it: money in paise. */
export const targetInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Give it a name').max(60, 'Keep it under 60 characters'),
    kind: z.enum(['step_up', 'flat', 'goal', 'step_down']),
    frequency: z.enum(['weekly', 'monthly']),
    startDate: isoDate,
    count: z.number().int(),
    startAmount: z.number().int(),
    step: z.number().int(),
    goalTotal: z.number().int().nullable(),
    missedRule: z.enum(['carry', 'spread', 'skip']),
    accountLabel: optionalText(40, 'Keep it under 40 characters'),
    allocDueId: z.string().min(1).nullable(),
    allocLoanId: z.string().min(1).nullable(),
    color: z.enum(NOTE_COLORS),
    icon: z.enum(TARGET_ICONS),
    notes: optionalNotes(),
  })
  .superRefine((v, ctx) => {
    const errors = validatePlan({ ...v, startDate: v.startDate as ISODate, goalTotal: v.kind === 'goal' ? v.goalTotal : null });
    for (const [path, message] of Object.entries(errors)) ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.allocDueId && v.allocLoanId) ctx.addIssue({ code: 'custom', path: ['allocDueId'], message: 'Choose one debt to save for' });
  });
export type TargetInput = z.input<typeof targetInputSchema>;

export const depositInputSchema = z.object({
  amount: money.optional(),
  paidOn: isoDate.optional(),
});
export type DepositInput = z.input<typeof depositInputSchema>;

export const extraInputSchema = z.object({
  amount: money,
  paidOn: isoDate,
  source: optionalText(40, 'Keep it under 40 characters'),
  note: optionalText(200),
});
export type ExtraInput = z.input<typeof extraInputSchema>;

export const payoutInputSchema = z.object({
  amount: money,
  paidOn: isoDate,
  note: optionalText(200),
});
export type PayoutInput = z.input<typeof payoutInputSchema>;
