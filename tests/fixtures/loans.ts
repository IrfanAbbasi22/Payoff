import type { BalanceAdjustment, EmiPayment, LoanFacts, LoanTerms, Prepayment, PrepayStrategy, TermsChange } from '@/types/domain';
import { isoDate } from '@/lib/engine/dates';
import { asBasisPoints, rupees } from '@/lib/engine/money';

export const d = isoDate;
export const rs = rupees;
export const bp = asBasisPoints;

export function terms(overrides: Partial<LoanTerms> = {}): LoanTerms {
  return {
    principal: rs(200000),
    annualRate: bp(1800),
    interestType: 'reducing',
    tenureMonths: 30,
    emi: rs(8328),
    emiDay: 5,
    startDate: d('2025-01-05'),
    firstEmiDate: d('2025-02-05'),
    emiRounding: 'rupee',
    prepayAccrual: 'daily',
    brokenPeriod: 'none',
    ...overrides,
  };
}

export function facts(overrides: Partial<LoanFacts> = {}): LoanFacts {
  return { payments: [], prepayments: [], adjustments: [], termsChanges: [], ...overrides };
}

let counter = 0;
const id = (prefix: string) => `${prefix}-${++counter}`;

export function prepay(date: string, amount: number, strategy: PrepayStrategy, fee = 0): Prepayment {
  return {
    id: id('pre'),
    loanId: 'loan' as Prepayment['loanId'],
    effectiveDate: d(date),
    amount: rs(amount),
    fee: rs(fee),
    strategy,
    mode: 'upi',
    reference: null,
    notes: null,
  };
}

export function pay(seq: number, date: string, amount: number, charges = 0): EmiPayment {
  return {
    id: id('pay'),
    loanId: 'loan' as EmiPayment['loanId'],
    installmentSeq: seq,
    paidOn: d(date),
    amount: rs(amount),
    charges: rs(charges),
    mode: 'auto_debit',
    reference: null,
    notes: null,
  };
}

export function adjust(date: string, lender: number, thenKeep: 'emi' | 'end_date'): BalanceAdjustment {
  return {
    id: id('adj'),
    loanId: 'loan' as BalanceAdjustment['loanId'],
    asOfDate: d(date),
    lenderBalance: rs(lender),
    thenKeep,
    source: 'statement',
    reason: null,
  };
}

export function termsChange(date: string, change: { rate?: number; emi?: number }): TermsChange {
  return {
    id: id('tc'),
    loanId: 'loan' as TermsChange['loanId'],
    effectiveDate: d(date),
    newRate: change.rate === undefined ? null : bp(change.rate),
    newEmi: change.emi === undefined ? null : rs(change.emi),
    reason: null,
  };
}
