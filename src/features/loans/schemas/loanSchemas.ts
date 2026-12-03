import { z } from 'zod';

import { daysInMonth, isValidISODate, parts } from '@/lib/engine/dates';
import { solveTenure } from '@/lib/engine/emi';
import { monthlyRate } from '@/lib/engine/money';
import type { ISODate } from '@/types/domain';
import { parseInteger, parsePercent, toPaise } from '@/utils/parse';
import { isoDate, MAX_PAISE, optionalText, paise, rupeeField } from '@/utils/validation';

// ---------------------------------------------------------------------------
// Service inputs (amounts in paise, rates in basis points)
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
// Loan form (what the inputs hold: strings)
// ---------------------------------------------------------------------------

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
