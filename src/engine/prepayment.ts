import type {
  BasisPoints,
  EmiRounding,
  ISODate,
  LoanFacts,
  LoanSnapshot,
  LoanTerms,
  Paise,
  Prepayment,
  PrepaymentBaseline,
  PrepaymentImpact,
  PrepaymentScenario,
  PrepayStrategy,
} from '../domain/types';
import { addMonthsClamped, parts } from './dates';
import { asPaise } from './money';
import { replayLoan } from './snapshot';

export interface PrepaymentDraft {
  effectiveDate: ISODate;
  amount: Paise;
  fee?: Paise;
}

const DRAFT_ID = '__draft__';

/**
 * Compare "reduce EMI" and "reduce tenure" for a prepayment that has not
 * been saved. Nothing is written anywhere: the draft is added to an in-memory
 * copy of the facts and replayed three times (without, and with each strategy).
 */
export function comparePrepayment(terms: LoanTerms, facts: LoanFacts, draft: PrepaymentDraft, asOf: ISODate): PrepaymentImpact {
  const base = replayLoan(terms, facts, asOf, { skipAttribution: true });
  const fee = draft.fee ?? asPaise(0);

  const run = (strategy: PrepayStrategy) => {
    const prepayment: Prepayment = {
      id: DRAFT_ID,
      loanId: 'draft' as Prepayment['loanId'],
      effectiveDate: draft.effectiveDate,
      amount: draft.amount,
      fee,
      strategy,
      mode: 'other',
      reference: null,
      notes: null,
    };
    return replayLoan(terms, { ...facts, prepayments: [...facts.prepayments, prepayment] }, asOf, { skipAttribution: true });
  };
  const withEmi = run('reduce_emi');
  const withTenure = run('reduce_tenure');

  const effect = withEmi.prepaymentEffects.find((e) => e.prepaymentId === DRAFT_ID);
  const fromSeq = effect?.seq ?? 1;

  const before: PrepaymentBaseline = {
    outstanding: effect?.principalBefore ?? base.outstanding,
    emi: effect?.emiBefore ?? base.currentEmi,
    remainingInstallments: effect?.remainingBefore ?? base.remainingInstallments,
    closeDate: base.projectedCloseDate,
    lastEmi: lastEmi(base),
    interestRemaining: interestFrom(base, fromSeq),
  };

  const reduceEmi = scenario('reduce_emi', base, withEmi, fromSeq);
  const reduceTenure = scenario('reduce_tenure', base, withTenure, fromSeq);

  return {
    before,
    reduceEmi,
    reduceTenure,
    fee,
    netBenefit: {
      reduceEmi: asPaise(reduceEmi.interestSaved - fee),
      reduceTenure: asPaise(reduceTenure.interestSaved - fee),
    },
    warnings: [...withEmi.warnings, ...withTenure.warnings].filter(
      (w, i, all) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(w)) === i,
    ),
  };
}

function scenario(strategy: PrepayStrategy, base: LoanSnapshot, after: LoanSnapshot, fromSeq: number): PrepaymentScenario {
  const effect = after.prepaymentEffects.find((e) => e.prepaymentId === DRAFT_ID);
  const emiBefore = effect?.emiBefore ?? base.currentEmi;
  const emiAfter = effect?.emiAfter ?? after.currentEmi;
  return {
    strategy,
    outstandingAfter: effect?.principalAfter ?? after.outstanding,
    emi: emiAfter,
    remainingInstallments: effect?.remainingAfter ?? after.remainingInstallments,
    closeDate: after.projectedCloseDate,
    lastEmi: lastEmi(after),
    interestRemaining: interestFrom(after, fromSeq),
    interestSaved: asPaise(base.totals.totalInterest - after.totals.totalInterest),
    emiSavedPerMonth: asPaise(emiBefore - emiAfter),
    installmentsSaved: base.schedule.length - after.schedule.length,
  };
}

function interestFrom(snapshot: LoanSnapshot, seq: number): Paise {
  return asPaise(snapshot.schedule.filter((r) => r.seq >= seq).reduce((s, r) => s + r.interest, 0));
}

function lastEmi(snapshot: LoanSnapshot): Paise {
  return snapshot.schedule[snapshot.schedule.length - 1]?.emi ?? asPaise(0);
}

export interface SimulatorInput {
  outstanding: Paise;
  annualRate: BasisPoints;
  emi: Paise;
  remainingMonths: number;
  prepayment: Paise;
  fee?: Paise;
  /** Due date of the next EMI. The prepayment is assumed to be made right after the last EMI. */
  nextDueDate: ISODate;
  /** Defaults to the day of `nextDueDate`. Pass 31 for a month-end EMI that falls on 30 Apr, etc. */
  emiDay?: number;
  emiRounding?: EmiRounding;
}

/**
 * Standalone what-if for the Simulator screen: models the remaining part of a
 * loan from its current outstanding, without touching any stored loan.
 */
export function simulatePrepayment(input: SimulatorInput): PrepaymentImpact {
  const emiDay = input.emiDay ?? parts(input.nextDueDate).d;
  const cycleStart = addMonthsClamped(input.nextDueDate, -1, emiDay);
  const terms: LoanTerms = {
    principal: input.outstanding,
    annualRate: input.annualRate,
    interestType: 'reducing',
    tenureMonths: input.remainingMonths,
    emi: input.emi,
    emiDay,
    startDate: cycleStart,
    firstEmiDate: input.nextDueDate,
    emiRounding: input.emiRounding ?? 'rupee',
    prepayAccrual: 'daily',
    brokenPeriod: 'none',
  };
  const empty: LoanFacts = { payments: [], prepayments: [], adjustments: [], termsChanges: [] };
  return comparePrepayment(terms, empty, { effectiveDate: cycleStart, amount: input.prepayment, fee: input.fee }, cycleStart);
}
