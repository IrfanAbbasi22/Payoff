import { z } from 'zod';

import { toPaise } from '@/utils/parse';
import { isoDate, MAX_PAISE, notesField, optionalNotes, optionalText, paise, rupeeField } from '@/utils/validation';

/** Service input for a prepayment (amounts in paise). */
export const prepaymentInputSchema = z.object({
  loanId: z.string().min(1),
  effectiveDate: isoDate,
  amount: paise.positive('Amount must be more than zero').max(MAX_PAISE),
  fee: paise.max(MAX_PAISE),
  strategy: z.enum(['reduce_emi', 'reduce_tenure']),
  mode: z.enum(['upi', 'bank_transfer', 'cash', 'other']),
  reference: optionalText(80),
  notes: optionalNotes(),
});

export type PrepaymentInput = z.input<typeof prepaymentInputSchema>;

/** The prepayment form (what the inputs hold: strings). */
export const prepaymentFormSchema = z.object({
  loanId: z.string().min(1, 'Choose a loan'),
  effectiveDate: isoDate,
  amount: rupeeField('the amount'),
  fee: rupeeField('charges', { allowZero: true }).or(z.literal('')),
  strategy: z.enum(['reduce_emi', 'reduce_tenure']),
  mode: z.enum(['upi', 'bank_transfer', 'cash', 'other']),
  reference: z.string().max(80),
  notes: notesField(),
});

export type PrepaymentFormValues = z.infer<typeof prepaymentFormSchema>;

export function prepaymentFormToInput(f: PrepaymentFormValues): PrepaymentInput {
  return {
    loanId: f.loanId,
    effectiveDate: f.effectiveDate,
    amount: toPaise(f.amount),
    fee: f.fee === '' ? 0 : toPaise(f.fee),
    strategy: f.strategy,
    mode: f.mode,
    reference: f.reference,
    notes: f.notes,
  };
}
