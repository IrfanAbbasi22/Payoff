import { z } from 'zod';

import { daysInMonth, isValidISODate, parts } from '../engine/dates';
import { solveTenure } from '../engine/emi';
import { monthlyRate } from '../engine/money';
import { parseAmount, parseInteger, parsePercent } from '../lib/parse';
import type { ISODate, Paise } from './types';

const isoDate = z.string().refine(isValidISODate, 'Enter a valid date');
const paise = z.number().int().nonnegative();
const MAX_PAISE = 100_000_000_00; // ₹10 crore, far above any personal loan

// ---------------------------------------------------------------------------
// Service-level inputs (numbers already in paise / bp). Services validate
// with these so no screen can bypass the rules.
// ---------------------------------------------------------------------------

export const loanInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(60, 'Keep it under 60 characters'),
    lender: z.string().trim().min(1, 'Lender is required').max(60),
    category: z.enum(['personal', 'credit_card', 'consumer', 'other']),
    originalAmount: paise.positive('Must be more than zero').max(MAX_PAISE),
    principal: paise.positive('Must be more than zero').max(MAX_PAISE),
    annualRate: z.number().int().min(0).max(10000, 'Rate must be 100% or less'),
    interestType: z.enum(['reducing', 'flat']),
    tenureMonths: z.number().int().min(1, 'At least 1 month').max(480, 'At most 480 months'),
    emi: paise.positive('Must be more than zero').max(MAX_PAISE),
    emiDay: z.number().int().min(1).max(31),
    startDate: isoDate,
    firstEmiDate: isoDate,
    emiRounding: z.enum(['rupee', 'paise']),
    prepayAccrual: z.enum(['daily', 'next_cycle']),
    brokenPeriod: z.enum(['none', 'added_to_first_emi', 'paid_upfront']),
    notes: z.string().trim().max(500).nullable(),
  })
  .superRefine((v, ctx) => {
    if (isValidISODate(v.startDate) && isValidISODate(v.firstEmiDate)) {
      if (v.firstEmiDate <= v.startDate) {
        ctx.addIssue({ code: 'custom', path: ['firstEmiDate'], message: 'First EMI must be after the loan start date' });
      }
      const { y, m, d } = parts(v.firstEmiDate as ISODate);
      if (d !== Math.min(v.emiDay, daysInMonth(y, m))) {
        ctx.addIssue({ code: 'custom', path: ['emiDay'], message: 'EMI day must match the first EMI date' });
      }
    }
    if (v.emi * v.tenureMonths < v.principal) {
      ctx.addIssue({ code: 'custom', path: ['emi'], message: 'EMI × tenure is less than the principal' });
    }
    if (v.interestType === 'reducing' && v.annualRate > 0 && solveTenure(v.principal, monthlyRate(v.annualRate), v.emi) === null) {
      ctx.addIssue({ code: 'custom', path: ['emi'], message: 'EMI does not cover the monthly interest' });
    }
  });

export type LoanInput = z.infer<typeof loanInputSchema>;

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

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((s) => (s ? s : null));

export const prepaymentInputSchema = z.object({
  loanId: z.string().min(1),
  effectiveDate: isoDate,
  amount: paise.positive('Amount must be more than zero').max(MAX_PAISE),
  fee: paise.max(MAX_PAISE),
  strategy: z.enum(['reduce_emi', 'reduce_tenure']),
  mode: z.enum(['upi', 'bank_transfer', 'cash', 'other']),
  reference: optionalText(80),
  notes: optionalText(500),
});

export type PrepaymentInput = z.input<typeof prepaymentInputSchema>;

export const balanceCorrectionInputSchema = z.object({
  loanId: z.string().min(1),
  asOfDate: isoDate,
  lenderBalance: paise.max(MAX_PAISE),
  thenKeep: z.enum(['emi', 'end_date']),
  source: z.enum(['statement', 'app_screenshot', 'foreclosure_letter', 'other']),
  reason: optionalText(300),
});

export type BalanceCorrectionInput = z.input<typeof balanceCorrectionInputSchema>;

export const termsChangeInputSchema = z
  .object({
    loanId: z.string().min(1),
    effectiveDate: isoDate,
    newRate: z.number().int().min(0).max(10000, 'Rate must be 100% or less').nullable(),
    newEmi: paise.positive('EMI must be more than zero').max(MAX_PAISE).nullable(),
    reason: optionalText(300),
  })
  .refine((v) => v.newRate !== null || v.newEmi !== null, { message: 'Change the rate, the EMI, or both', path: ['newRate'] });

export type TermsChangeInput = z.input<typeof termsChangeInputSchema>;

export const closureInputSchema = z.object({
  loanId: z.string().min(1),
  closedOn: isoDate,
  kind: z.enum(['natural', 'foreclosure', 'settlement', 'manual']),
  /** Principal paid to close the loan (foreclosure/settlement). Recorded as a final prepayment. */
  finalPayment: paise.max(MAX_PAISE),
  /** Foreclosure charges, GST and interest for the part month. */
  fee: paise.max(MAX_PAISE),
  mode: z.enum(['upi', 'bank_transfer', 'cash', 'other']),
  reference: optionalText(80),
  notes: optionalText(500),
});

export type ClosureInput = z.input<typeof closureInputSchema>;

// ---------------------------------------------------------------------------
// Form schemas: what the screens hold (strings), validated and converted.
// ---------------------------------------------------------------------------

const rupeeField = (label: string, { allowZero = false } = {}) =>
  z.string().superRefine((s, ctx) => {
    const n = parseAmount(s);
    if (n === null) ctx.addIssue({ code: 'custom', message: `Enter ${label} in ₹` });
    else if (!allowZero && n <= 0) ctx.addIssue({ code: 'custom', message: `${label[0]!.toUpperCase()}${label.slice(1)} must be more than zero` });
  });

export const toPaise = (s: string): Paise => Math.round((parseAmount(s) ?? 0) * 100) as Paise;

export const loanFormSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  lender: z.string().trim().min(1, 'Lender is required').max(60),
  category: z.enum(['personal', 'credit_card', 'consumer', 'other']),
  originalAmount: rupeeField('the loan amount'),
  principal: rupeeField('the principal'),
  annualRate: z.string().superRefine((s, ctx) => {
    const n = parsePercent(s);
    if (n === null || n > 100) ctx.addIssue({ code: 'custom', message: 'Enter a rate between 0 and 100%' });
  }),
  interestType: z.enum(['reducing', 'flat']),
  tenureMonths: z.string().superRefine((s, ctx) => {
    const n = parseInteger(s);
    if (n === null || n < 1 || n > 480) ctx.addIssue({ code: 'custom', message: 'Enter 1 to 480 months' });
  }),
  emi: rupeeField('the EMI'),
  emiDay: z.string().superRefine((s, ctx) => {
    const n = parseInteger(s);
    if (n === null || n < 1 || n > 31) ctx.addIssue({ code: 'custom', message: 'Day 1 to 31' });
  }),
  startDate: isoDate,
  firstEmiDate: isoDate,
  emiRounding: z.enum(['rupee', 'paise']),
  prepayAccrual: z.enum(['daily', 'next_cycle']),
  brokenPeriod: z.enum(['none', 'added_to_first_emi', 'paid_upfront']),
  notes: z.string().max(500),
});

export type LoanFormValues = z.infer<typeof loanFormSchema>;

export function loanFormToInput(f: LoanFormValues): LoanInput {
  return {
    name: f.name.trim(),
    lender: f.lender.trim(),
    category: f.category,
    originalAmount: toPaise(f.originalAmount),
    principal: toPaise(f.principal),
    annualRate: Math.round((parsePercent(f.annualRate) ?? 0) * 100),
    interestType: f.interestType,
    tenureMonths: parseInteger(f.tenureMonths) ?? 0,
    emi: toPaise(f.emi),
    emiDay: parseInteger(f.emiDay) ?? 0,
    startDate: f.startDate,
    firstEmiDate: f.firstEmiDate,
    emiRounding: f.emiRounding,
    prepayAccrual: f.prepayAccrual,
    brokenPeriod: f.brokenPeriod,
    notes: f.notes.trim() ? f.notes.trim() : null,
  };
}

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

export const prepaymentFormSchema = z.object({
  loanId: z.string().min(1, 'Choose a loan'),
  effectiveDate: isoDate,
  amount: rupeeField('the amount'),
  fee: rupeeField('charges', { allowZero: true }).or(z.literal('')),
  strategy: z.enum(['reduce_emi', 'reduce_tenure']),
  mode: z.enum(['upi', 'bank_transfer', 'cash', 'other']),
  reference: z.string().max(80),
  notes: z.string().max(500),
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
