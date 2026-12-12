import { z } from 'zod';

import { addMonthsClamped, daysInMonth, isValidISODate, parts } from '@/lib/engine/dates';
import { runningLoanPrincipal, solveTenure } from '@/lib/engine/emi';
import { monthlyRate } from '@/lib/engine/money';
import { buildSchedule } from '@/lib/engine/schedule';
import type { ISODate, LoanTerms, Paise } from '@/types/domain';
import { parseAmount, parseInteger, parsePercent, toPaise } from '@/utils/parse';
import { isoDate, MAX_PAISE, NOTES_MAX, NOTES_TOO_LONG, notesField, optionalNotes, optionalText, paise, rupeeField } from '@/utils/validation';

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
    notes: z.string().trim().max(NOTES_MAX, NOTES_TOO_LONG).nullable(),
    /** EMIs paid before tracking began, for a loan added part-way. Absent or null: tracked from the start. */
    priorEmis: z.number().int().min(0, 'Cannot be negative').max(479).nullish(),
  })
  .superRefine((v, ctx) => {
    if (v.priorEmis != null && v.priorEmis + v.tenureMonths > 480) {
      ctx.addIssue({ code: 'custom', path: ['tenureMonths'], message: 'At most 480 EMIs in all' });
    }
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
  notes: optionalNotes(),
});

export type ClosureInput = z.input<typeof closureInputSchema>;

// ---------------------------------------------------------------------------
// Loan form (what the inputs hold: strings)
// ---------------------------------------------------------------------------

/**
 * 'new': the loan's own terms from day one. 'running': a loan added part-way,
 * described the way the lender's app shows it today. Then `tenureMonths` is the
 * total number of EMIs, `priorEmis` how many are paid, `firstEmiDate` the next
 * EMI, and the principal is derived from the EMIs left (see runningLoanPrincipal).
 */
export const loanFormSchema = z
  .object({
    mode: z.enum(['new', 'running']),
    name: z.string().trim().min(1, 'Name is required').max(60),
    lender: z.string().trim().min(1, 'Lender is required').max(60),
    category: z.enum(['personal', 'credit_card', 'consumer', 'other']),
    originalAmount: z.string(),
    principal: z.string(),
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
    notes: notesField(),
    priorEmis: z.string(),
    lastEmi: z.string(),
  })
  .superRefine((f, ctx) => {
    const amount = (field: 'originalAmount' | 'principal' | 'lastEmi', label: string, optional: boolean) => {
      if (optional && f[field].trim() === '') return;
      const n = parseAmount(f[field]);
      if (n === null) ctx.addIssue({ code: 'custom', path: [field], message: `Enter ${label} in ₹` });
      else if (n <= 0) ctx.addIssue({ code: 'custom', path: [field], message: 'Must be more than zero' });
    };
    if (f.mode === 'new') {
      amount('originalAmount', 'the loan amount', false);
      amount('principal', 'the principal', false);
      return;
    }
    amount('originalAmount', 'the loan amount', true);
    amount('lastEmi', 'the last EMI', true);
    const prior = parseInteger(f.priorEmis);
    if (prior === null) ctx.addIssue({ code: 'custom', path: ['priorEmis'], message: 'Enter how many EMIs are paid' });
    const total = parseInteger(f.tenureMonths);
    if (prior !== null && total !== null && prior >= total) {
      ctx.addIssue({ code: 'custom', path: ['tenureMonths'], message: 'Must be more than the EMIs paid so far' });
    }
  });

export type LoanFormValues = z.infer<typeof loanFormSchema>;

function runningTerms(f: LoanFormValues) {
  const prior = parseInteger(f.priorEmis) ?? 0;
  const remaining = Math.max(1, (parseInteger(f.tenureMonths) ?? 0) - prior);
  const annualRate = Math.round((parsePercent(f.annualRate) ?? 0) * 100);
  const emi = toPaise(f.emi);
  const lastEmi = f.lastEmi.trim() ? toPaise(f.lastEmi) : emi;
  const emiDay = parseInteger(f.emiDay) ?? 1;
  const principal = runningLoanPrincipal(annualRate, emi, remaining, lastEmi);
  return {
    prior,
    remaining,
    principal,
    startDate: isValidISODate(f.firstEmiDate) ? addMonthsClamped(f.firstEmiDate as ISODate, -1, emiDay) : f.startDate,
  };
}

export function loanFormToInput(f: LoanFormValues): LoanInput {
  const common = {
    name: f.name.trim(),
    lender: f.lender.trim(),
    category: f.category,
    annualRate: Math.round((parsePercent(f.annualRate) ?? 0) * 100),
    emi: toPaise(f.emi),
    emiDay: parseInteger(f.emiDay) ?? 0,
    firstEmiDate: f.firstEmiDate,
    emiRounding: f.emiRounding,
    prepayAccrual: f.prepayAccrual,
    notes: f.notes.trim() ? f.notes.trim() : null,
  };
  if (f.mode === 'running') {
    const r = runningTerms(f);
    return {
      ...common,
      originalAmount: f.originalAmount.trim() ? toPaise(f.originalAmount) : r.principal,
      principal: r.principal,
      interestType: 'reducing',
      tenureMonths: r.remaining,
      startDate: r.startDate,
      brokenPeriod: 'none',
      priorEmis: r.prior,
    };
  }
  return {
    ...common,
    originalAmount: toPaise(f.originalAmount),
    principal: toPaise(f.principal),
    interestType: f.interestType,
    tenureMonths: parseInteger(f.tenureMonths) ?? 0,
    startDate: f.startDate,
    brokenPeriod: f.brokenPeriod,
    priorEmis: null,
  };
}

/**
 * Payoff's remaining schedule for a running loan as typed so far, for the form's
 * live summary. Null until the figures are complete enough to calculate.
 */
export function runningPreview(f: LoanFormValues): { principal: Paise; emi: Paise; regularCount: number; lastEmi: Paise; lastDate: ISODate } | null {
  if (f.mode !== 'running') return null;
  const parsed = loanFormSchema.safeParse(f);
  if (!parsed.success) return null;
  const input = loanFormToInput(parsed.data);
  if (input.principal <= 0) return null;
  const rows = buildSchedule(input as unknown as LoanTerms, { prepayments: [], adjustments: [], termsChanges: [] }).rows;
  const last = rows[rows.length - 1];
  if (!last) return null;
  return { principal: input.principal as Paise, emi: input.emi as Paise, regularCount: rows.length - 1, lastEmi: last.emi, lastDate: last.dueDate };
}

const rupeesText = (paise: number) => String(paise / 100);

/** Form values for editing a saved loan. A running loan reopens with its last EMI recalculated from its terms. */
export function loanToForm(loan: LoanInput): LoanFormValues {
  const running = loan.priorEmis != null;
  let lastEmi = '';
  if (running) {
    const rows = buildSchedule(loan as unknown as LoanTerms, { prepayments: [], adjustments: [], termsChanges: [] }).rows;
    const last = rows[rows.length - 1]?.emi ?? loan.emi;
    // The lender's figure was typed in rupees; show it the same way so saving unchanged keeps the same principal.
    lastEmi = rupeesText(loan.emiRounding === 'rupee' ? Math.round(last / 100) * 100 : last);
  }
  return {
    mode: running ? 'running' : 'new',
    name: loan.name,
    lender: loan.lender,
    category: loan.category,
    originalAmount: running && loan.originalAmount === loan.principal ? '' : rupeesText(loan.originalAmount),
    principal: rupeesText(loan.principal),
    annualRate: String(loan.annualRate / 100),
    interestType: loan.interestType,
    tenureMonths: String(loan.tenureMonths + (loan.priorEmis ?? 0)),
    emi: rupeesText(loan.emi),
    emiDay: String(loan.emiDay),
    startDate: loan.startDate,
    firstEmiDate: loan.firstEmiDate,
    emiRounding: loan.emiRounding,
    prepayAccrual: loan.prepayAccrual,
    brokenPeriod: loan.brokenPeriod,
    notes: loan.notes ?? '',
    priorEmis: running ? String(loan.priorEmis) : '',
    lastEmi,
  };
}
