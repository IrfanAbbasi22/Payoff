import type {
  AdjustmentEffect,
  BasisPoints,
  EngineWarning,
  ISODate,
  LoanFacts,
  LoanTerms,
  Paise,
  PrepayStrategy,
} from '../domain/types';
import { addMonthsClamped, daysBetween, dueDateFor, yearFraction } from './dates';
import { computeEmi, solveFlatTenure, solveTenure } from './emi';
import { asPaise, monthlyRate, roundEmi, roundPaise } from './money';

/**
 * Projected schedule row before payments are matched to it. Every field is
 * derived from the loan terms plus dated facts; nothing here is stored as
 * history.
 */
export interface ProjectedRow {
  seq: number;
  periodStart: ISODate;
  dueDate: ISODate;
  opening: Paise;
  emi: Paise;
  interest: Paise;
  principal: Paise;
  prepaid: Paise;
  adjustment: Paise;
  closing: Paise;
  isFinal: boolean;
  /** Balance changes inside the cycle, in date order, for as-of balance lookups. */
  jumps: { date: ISODate; delta: number; kind: 'prepayment' | 'adjustment' }[];
}

export interface RawPrepaymentEffect {
  prepaymentId: string;
  seq: number;
  effectiveDate: ISODate;
  applied: Paise;
  principalBefore: Paise;
  principalAfter: Paise;
  emiBefore: Paise;
  emiAfter: Paise;
  remainingBefore: number;
  remainingAfter: number;
}

export interface ScheduleResult {
  rows: ProjectedRow[];
  upfrontInterest: Paise;
  prepaymentEffects: RawPrepaymentEffect[];
  adjustmentEffects: AdjustmentEffect[];
  warnings: EngineWarning[];
}

/** Hard stop so a bad EMI can never produce an endless schedule (40 years). */
export const MAX_INSTALLMENTS = 480;

type Jump =
  | { kind: 'prepayment'; id: string; date: ISODate; effective: ISODate; amount: number; strategy: PrepayStrategy }
  | { kind: 'adjustment'; id: string; date: ISODate; effective: ISODate; lenderBalance: number; strategy: PrepayStrategy };

type TermsEvent = { id: string; date: ISODate; newRate: BasisPoints | null; newEmi: Paise | null };

/**
 * Build the projected amortization schedule by replaying the loan's dated
 * facts in order.
 *
 * Rules (see the Phase 1 plan for rationale):
 * - Cycle k runs from the previous due date (disbursal date for k = 1) up to,
 *   but not including, due date k. A fact dated exactly on a due date belongs
 *   to the next cycle.
 * - Reducing loans charge opening x r per cycle. When the balance changes
 *   mid-cycle (prepayment or lender correction) and accrual is 'daily', the
 *   cycle's interest is r x the day-weighted average balance. With
 *   'next_cycle' accrual, and always for flat loans, the change takes effect
 *   from the next cycle.
 * - A prepayment with 'reduce_emi' keeps the number of remaining installments
 *   and recomputes the EMI; 'reduce_tenure' keeps the EMI and recomputes the
 *   count. A lender correction does the same with thenKeep 'end_date' / 'emi'.
 * - A terms change applies from the first cycle starting on or after its date.
 *   A new rate alone keeps the EMI (tenure flexes), as Indian lenders do for
 *   floating-rate resets.
 * - The final installment clears the balance, so it absorbs rounding.
 * - Recorded EMI payments do not change the projection (the lender's schedule
 *   assumes on-time EMIs); they are matched to rows in the snapshot.
 */
export function buildSchedule(terms: LoanTerms, facts: Pick<LoanFacts, 'prepayments' | 'adjustments' | 'termsChanges'>): ScheduleResult {
  const warnings: EngineWarning[] = [];
  const rows: ProjectedRow[] = [];
  const prepaymentEffects: RawPrepaymentEffect[] = [];
  const adjustmentEffects: AdjustmentEffect[] = [];
  const isFlat = terms.interestType === 'flat';
  const daily = terms.prepayAccrual === 'daily' && !isFlat;

  if (isFlat && facts.prepayments.length > 0) warnings.push({ code: 'FLAT_RATE_PREPAY_ESTIMATE' });

  // --- state -------------------------------------------------------------
  let balance: number = terms.principal;
  let rate: number = terms.annualRate;
  let emi: number = terms.emi;
  let lastSeq = terms.tenureMonths;
  // Flat loans charge fixed interest on a base principal; prepayments reset the base.
  let flatInterest = isFlat ? roundPaise(terms.principal * monthlyRate(rate)) : 0;

  // --- broken-period interest -------------------------------------------
  let upfrontInterest = 0;
  let firstCycleExtraInterest = 0;
  if (terms.brokenPeriod !== 'none') {
    const regularStart = addMonthsClamped(terms.firstEmiDate, -1, terms.emiDay);
    // Positive when disbursal is earlier than one month before the first EMI.
    const fraction = yearFraction(terms.startDate, regularStart);
    const bpi = roundPaise(terms.principal * (rate / 10000) * fraction);
    if (terms.brokenPeriod === 'paid_upfront') upfrontInterest = Math.max(0, bpi);
    else firstCycleExtraInterest = bpi;
  }

  // --- order the facts -----------------------------------------------------
  const jumps: Jump[] = [];
  for (const p of facts.prepayments) {
    jumps.push({ kind: 'prepayment', id: p.id, date: p.effectiveDate, effective: p.effectiveDate, amount: p.amount, strategy: p.strategy });
  }
  for (const a of facts.adjustments) {
    jumps.push({
      kind: 'adjustment',
      id: a.id,
      date: a.asOfDate,
      effective: a.asOfDate,
      lenderBalance: a.lenderBalance,
      strategy: a.thenKeep === 'emi' ? 'reduce_tenure' : 'reduce_emi',
    });
  }
  for (const j of jumps) {
    if (j.date < terms.startDate) {
      warnings.push({ code: 'FACT_BEFORE_LOAN_START', id: j.id });
      j.effective = terms.startDate;
    }
  }
  if (!daily) {
    // Shift each fact to the due date that ends its cycle, i.e. the start of the next cycle.
    for (const j of jumps) {
      let seq = 1;
      while (seq <= MAX_INSTALLMENTS && dueDateFor(terms.firstEmiDate, terms.emiDay, seq) <= j.effective) seq++;
      const due = dueDateFor(terms.firstEmiDate, terms.emiDay, seq);
      // A fact on the disbursal date itself applies immediately.
      if (j.effective > terms.startDate) j.effective = due;
    }
  }
  // Same date: lender correction first (it states the balance), then prepayments; stable by input order.
  const kindOrder = { adjustment: 0, prepayment: 1 } as const;
  const ordered = jumps
    .map((j, i) => ({ j, i }))
    .sort((a, b) =>
      a.j.effective !== b.j.effective
        ? a.j.effective < b.j.effective
          ? -1
          : 1
        : kindOrder[a.j.kind] - kindOrder[b.j.kind] || a.i - b.i,
    )
    .map((x) => x.j);

  const termsEvents: TermsEvent[] = [...facts.termsChanges]
    .map((t) => ({ id: t.id, date: t.effectiveDate, newRate: t.newRate, newEmi: t.newEmi }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  let jumpIndex = 0;
  let termsIndex = 0;

  /** Re-derive EMI or end point after the balance changed during cycle `seq`. */
  const rebalance = (seq: number, strategy: PrepayStrategy) => {
    const remaining = Math.max(1, lastSeq - seq + 1);
    const r = monthlyRate(rate);
    if (balance <= 0) {
      lastSeq = seq;
      return;
    }
    if (isFlat) flatInterest = roundPaise(balance * r);
    if (strategy === 'reduce_emi') {
      emi = isFlat
        ? roundEmi(balance / remaining + flatInterest, terms.emiRounding)
        : computeEmi(balance, rate, remaining, terms.emiRounding);
    } else {
      const n = isFlat ? solveFlatTenure(balance, r, emi) : solveTenure(balance, r, emi);
      if (n === null) warnings.push({ code: 'EMI_BELOW_INTEREST', seq });
      else lastSeq = seq - 1 + n;
    }
  };

  let periodStart = terms.startDate;
  for (let seq = 1; ; seq++) {
    if (seq > MAX_INSTALLMENTS) {
      warnings.push({ code: 'SCHEDULE_TOO_LONG', maxInstallments: MAX_INSTALLMENTS });
      break;
    }
    const dueDate = dueDateFor(terms.firstEmiDate, terms.emiDay, seq);

    // Terms changes that start on or before this cycle.
    while (termsIndex < termsEvents.length && termsEvents[termsIndex]!.date <= periodStart) {
      const t = termsEvents[termsIndex++]!;
      if (t.newRate !== null) {
        rate = t.newRate;
        if (isFlat) flatInterest = roundPaise(balance * monthlyRate(rate));
      }
      if (t.newEmi !== null) emi = t.newEmi;
      if (balance > 0) {
        const r = monthlyRate(rate);
        const n = isFlat ? solveFlatTenure(balance, r, emi) : solveTenure(balance, r, emi);
        if (n === null) warnings.push({ code: 'EMI_BELOW_INTEREST', seq });
        else lastSeq = seq - 1 + n;
      }
    }

    const opening = balance;
    const periodDays = Math.max(1, daysBetween(periodStart, dueDate));
    let weighted = 0; // sum of balance x days
    let cursor = periodStart;
    let prepaid = 0;
    let adjustment = 0;
    let hadJump = false;
    const rowJumps: ProjectedRow['jumps'] = [];

    while (jumpIndex < ordered.length && ordered[jumpIndex]!.effective < dueDate) {
      const j = ordered[jumpIndex++]!;
      const at = j.effective < periodStart ? periodStart : j.effective;
      weighted += balance * daysBetween(cursor, at);
      cursor = at;
      hadJump = true;
      const emiBefore = emi;
      const lastBefore = lastSeq;
      const before = balance;
      if (j.kind === 'prepayment') {
        const applied = Math.min(j.amount, balance);
        if (j.amount > balance) {
          warnings.push({ code: 'PREPAY_EXCEEDS_OUTSTANDING', prepaymentId: j.id, excess: asPaise(j.amount - balance) });
        }
        balance -= applied;
        prepaid += applied;
        rowJumps.push({ date: at, delta: -applied, kind: 'prepayment' });
        rebalance(seq, j.strategy);
        prepaymentEffects.push({
          prepaymentId: j.id,
          seq,
          effectiveDate: at,
          applied: asPaise(applied),
          principalBefore: asPaise(before),
          principalAfter: asPaise(balance),
          emiBefore: asPaise(emiBefore),
          emiAfter: asPaise(emi),
          remainingBefore: Math.max(0, lastBefore - seq + 1),
          remainingAfter: balance <= 0 ? 0 : Math.max(0, lastSeq - seq + 1),
        });
      } else {
        const delta = j.lenderBalance - balance;
        balance = j.lenderBalance;
        adjustment += delta;
        rowJumps.push({ date: at, delta, kind: 'adjustment' });
        rebalance(seq, j.strategy);
        adjustmentEffects.push({
          adjustmentId: j.id,
          seq,
          calculatedBalance: asPaise(before),
          lenderBalance: asPaise(j.lenderBalance),
          delta: asPaise(delta),
        });
      }
    }
    weighted += balance * daysBetween(cursor, dueDate);

    // Loan fully cleared by a prepayment/correction at the very start of the cycle: nothing more is due.
    if (balance <= 0 && weighted <= 0) {
      if (hadJump && rows.length > 0) {
        const last = rows[rows.length - 1]!;
        // Record the cycle's balance changes on the last real row so totals still reconcile.
        last.prepaid = asPaise(last.prepaid + prepaid);
        last.adjustment = asPaise(last.adjustment + adjustment);
        last.closing = asPaise(0);
        last.jumps.push(...rowJumps);
        last.isFinal = true;
      } else if (hadJump) {
        rows.push(makeRow(seq, periodStart, dueDate, opening, 0, 0, 0, prepaid, adjustment, 0, true, rowJumps));
      }
      break;
    }

    let interestRaw: number;
    if (isFlat) interestRaw = balance > 0 || opening > 0 ? flatInterest : 0;
    else if (daily && hadJump) interestRaw = (monthlyRate(rate) * weighted) / periodDays;
    else interestRaw = opening * monthlyRate(rate);
    let interest = roundPaise(interestRaw);
    if (seq === 1) interest += firstCycleExtraInterest;
    interest = Math.max(0, interest);

    const regularEmi = emi + (seq === 1 ? firstCycleExtraInterest : 0);
    let principal: number;
    let rowEmi: number;
    let isFinal = false;
    if (balance <= 0 || balance + interest <= regularEmi || seq >= lastSeq) {
      principal = Math.max(0, balance);
      rowEmi = principal + interest;
      isFinal = true;
    } else {
      principal = regularEmi - interest;
      rowEmi = regularEmi;
      if (principal <= 0) {
        warnings.push({ code: 'EMI_BELOW_INTEREST', seq });
        rows.push(makeRow(seq, periodStart, dueDate, opening, rowEmi, interest, principal, prepaid, adjustment, balance - principal, false, rowJumps));
        break;
      }
    }
    balance -= principal;
    rows.push(makeRow(seq, periodStart, dueDate, opening, rowEmi, interest, principal, prepaid, adjustment, balance, isFinal, rowJumps));
    periodStart = dueDate;
    if (isFinal) break;
  }

  for (; jumpIndex < ordered.length; jumpIndex++) {
    warnings.push({ code: 'FACT_AFTER_LOAN_END', id: ordered[jumpIndex]!.id });
  }

  return { rows, upfrontInterest: asPaise(upfrontInterest), prepaymentEffects, adjustmentEffects, warnings };
}

function makeRow(
  seq: number,
  periodStart: ISODate,
  dueDate: ISODate,
  opening: number,
  emi: number,
  interest: number,
  principal: number,
  prepaid: number,
  adjustment: number,
  closing: number,
  isFinal: boolean,
  jumps: ProjectedRow['jumps'],
): ProjectedRow {
  return {
    seq,
    periodStart,
    dueDate,
    opening: asPaise(opening),
    emi: asPaise(emi),
    interest: asPaise(interest),
    principal: asPaise(principal),
    prepaid: asPaise(prepaid),
    adjustment: asPaise(adjustment),
    closing: asPaise(closing),
    isFinal,
    jumps,
  };
}
