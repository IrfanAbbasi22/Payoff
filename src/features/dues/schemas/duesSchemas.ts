import { z } from 'zod';

import { formatINR } from '@/utils/format';
import { isoDate, MAX_PAISE, optionalNotes, optionalText, paise } from '@/utils/validation';
import { MAX_DUE_EMIS } from '../utils/dues';
import { parts } from '@/lib/engine/dates';
import type { ISODate } from '@/types/domain';

const money = paise.positive('Must be more than zero').max(MAX_PAISE);

export const dueInputSchema = z
  .object({
    direction: z.enum(['to_me', 'by_me']),
    kind: z.enum(['instalments', 'one_time']),
    personName: z.string().trim().min(1, 'Enter a name').max(40, 'Keep it under 40 characters'),
    title: z.string().trim().min(1, 'Say what it was for').max(60, 'Keep it under 60 characters'),
    startedOn: isoDate,
    notes: optionalNotes(),
    // One go
    amount: money.nullish(),
    dueOn: isoDate.nullish(),
    sources: z.array(z.object({ name: z.string().trim().min(1, 'Enter a name').max(40), amount: money })).optional(),
    // Monthly EMIs
    emi: money.nullish(),
    firstDue: isoDate.nullish(),
    lastDue: isoDate.nullish(),
    priorReceived: z.number().int().min(0, 'Cannot be negative').max(479).optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.kind === 'instalments') {
      if (v.direction !== 'to_me') issue('kind', 'EMIs are only for money owed to you');
      if (!v.emi) issue('emi', 'Enter the monthly EMI');
      if (!v.firstDue) issue('firstDue', 'Enter the first EMI date');
      if (!v.lastDue) issue('lastDue', 'Enter the last EMI date');
      if (v.firstDue && v.lastDue) {
        if (v.lastDue < v.firstDue) issue('lastDue', 'Must be on or after the first EMI date');
        else {
          const f = parts(v.firstDue as ISODate);
          const l = parts(v.lastDue as ISODate);
          const count = l.y * 12 + l.m - (f.y * 12 + f.m) + 1;
          if (count > MAX_DUE_EMIS) issue('lastDue', `At most ${MAX_DUE_EMIS} EMIs`);
        }
      }
      return;
    }
    if (!v.amount) issue('amount', 'Enter the amount');
    if (!v.dueOn) issue('dueOn', 'Enter the date to settle by');
    const sources = v.sources ?? [];
    if (sources.length > 0) {
      if (v.direction !== 'to_me') issue('sources', 'Only for money you lent');
      const sum = sources.reduce((s, x) => s + x.amount, 0);
      if (v.amount && sum !== v.amount) issue('sources', `The sources add up to ${formatINR(sum)}, not ${formatINR(v.amount)}`);
    }
  });
export type DueInput = z.input<typeof dueInputSchema>;

export const paymentInputSchema = z.object({
  paidOn: isoDate,
  amount: money,
  note: optionalText(200),
});
export type DuePaymentInput = z.input<typeof paymentInputSchema>;
