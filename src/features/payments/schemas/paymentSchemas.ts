import { z } from 'zod';

import { toPaise } from '@/utils/parse';
import { isoDate, MAX_PAISE, paise, rupeeField } from '@/utils/validation';

/** Service input for an EMI payment (amounts in paise). */
export const paymentInputSchema = z.object({
  loanId: z.string().min(1),
  installmentSeq: z.number().int().min(1),
  paidOn: isoDate,
  amount: paise.positive('Amount must be more than zero').max(MAX_PAISE),
  charges: paise.max(MAX_PAISE),
  mode: z.enum(['auto_debit', 'upi', 'bank_transfer', 'cash', 'other']),
  reference: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .transform((s) => (s ? s : null)),
  notes: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .transform((s) => (s ? s : null)),
});

export type PaymentInput = z.input<typeof paymentInputSchema>;

/** The payment form (what the inputs hold: strings). */
export const paymentFormSchema = z.object({
  loanId: z.string().min(1, 'Choose a loan'),
  installmentSeq: z.string().min(1, 'Choose an installment'),
  paidOn: isoDate,
  amount: rupeeField('the amount'),
  charges: rupeeField('charges', { allowZero: true }).or(z.literal('')),
  mode: z.enum(['auto_debit', 'upi', 'bank_transfer', 'cash', 'other']),
  reference: z.string().max(80),
  notes: z.string().max(500),
});

export type PaymentFormValues = z.infer<typeof paymentFormSchema>;

export function paymentFormToInput(f: PaymentFormValues): PaymentInput {
  return {
    loanId: f.loanId,
    installmentSeq: Number(f.installmentSeq),
    paidOn: f.paidOn,
    amount: toPaise(f.amount),
    charges: f.charges === '' ? 0 : toPaise(f.charges),
    mode: f.mode,
    reference: f.reference,
    notes: f.notes,
  };
}
