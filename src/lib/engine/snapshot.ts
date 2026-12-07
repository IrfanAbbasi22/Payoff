import type {
  EngineWarning,
  InstallmentStatus,
  ISODate,
  LoanFacts,
  LoanSnapshot,
  LoanTerms,
  Paise,
  Prepayment,
  PrepaymentEffect,
  ScheduleRow,
} from '@/types/domain';
import { checkTerms } from './emi';
import { asPaise } from './money';
import { buildSchedule, type ProjectedRow, type ScheduleResult } from './schedule';

export interface ReplayOptions {
  /** Skip the per-prepayment interest-saved attribution (one extra schedule build per prepayment). */
  skipAttribution?: boolean;
}

/**
 * Replay a loan's terms and facts into a snapshot as of `asOf`.
 *
 * Pure: the same inputs always give the same output, and the only notion of
 * "today" is the `asOf` argument.
 */
export function replayLoan(terms: LoanTerms, facts: LoanFacts, asOf: ISODate, options: ReplayOptions = {}): LoanSnapshot {
  const result = buildSchedule(terms, facts);
  const warnings: EngineWarning[] = [...result.warnings];

  // A loan added part-way has the lender's current EMI and a principal derived from it, so the
  // EMI is right by construction even when the "terms imply" figure differs (smaller last EMI).
  const priorEmis = terms.priorEmis ?? 0;
  const termsCheck = terms.priorEmis == null ? checkTerms(terms) : null;
  if (termsCheck?.mismatch) {
    warnings.unshift({ code: 'EMI_TERMS_MISMATCH', expectedEmi: termsCheck.expectedEmi, givenEmi: terms.emi });
  }

  // --- match payments to installments ------------------------------------
  const paidBySeq = new Map<number, number>();
  let emiPaid = 0;
  let charges = 0;
  const maxSeq = result.rows.length ? result.rows[result.rows.length - 1]!.seq : 0;
  for (const p of facts.payments) {
    emiPaid += p.amount;
    charges += p.charges;
    if (p.installmentSeq < 1 || p.installmentSeq > maxSeq) {
      warnings.push({ code: 'PAYMENT_FOR_UNKNOWN_INSTALLMENT', paymentId: p.id, seq: p.installmentSeq });
    }
    paidBySeq.set(p.installmentSeq, (paidBySeq.get(p.installmentSeq) ?? 0) + p.amount);
  }

  const schedule: ScheduleRow[] = result.rows.map((row) => {
    const paid = paidBySeq.get(row.seq) ?? 0;
    if (paid > row.emi) warnings.push({ code: 'INSTALLMENT_OVERPAID', seq: row.seq, excess: asPaise(paid - row.emi) });
    return toScheduleRow(row, paid, asOf, priorEmis);
  });

  // --- outstanding principal as of asOf -----------------------------------
  const checkpoint = latestCheckpoint(facts, asOf);
  const covered = (row: ProjectedRow) => {
    const paid = paidBySeq.get(row.seq) ?? 0;
    return clamp(paid - row.interest, 0, Math.max(0, row.principal));
  };
  let outstanding = projectedBalanceAt(result, terms.principal, asOf);
  for (const row of result.rows) {
    if (row.dueDate <= asOf) {
      // Unpaid principal of past installments is still owed, unless a later lender correction already accounts for it.
      if (!checkpoint || row.dueDate > checkpoint.date) outstanding += Math.max(0, row.principal) - covered(row);
    } else {
      // Paid ahead of schedule.
      outstanding -= covered(row);
    }
  }
  outstanding = Math.max(0, outstanding);

  // --- totals ---------------------------------------------------------------
  let interestPaid = result.upfrontInterest as number;
  let principalCovered = 0;
  let interestRemaining = 0;
  let totalInterest = result.upfrontInterest as number;
  let totalEmi = 0;
  for (const row of result.rows) {
    const paid = paidBySeq.get(row.seq) ?? 0;
    const interestCovered = Math.min(paid, row.interest);
    interestPaid += interestCovered;
    interestRemaining += row.interest - interestCovered;
    principalCovered += covered(row);
    totalInterest += row.interest;
    totalEmi += row.emi;
  }
  const prepaidApplied = result.prepaymentEffects.reduce((s, e) => s + e.applied, 0);
  const prepaidToDate = result.prepaymentEffects
    .filter((e) => e.effectiveDate <= asOf)
    .reduce((s, e) => s + e.applied, 0);
  const prepaymentFees = facts.prepayments.reduce((s, p) => s + p.fee, 0);

  // --- interest saved by prepayments (counterfactual replays) -------------
  const prepaymentEffects = attributeSavings(terms, facts, result, totalInterest, options);
  const interestSaved = prepaymentEffects.reduce((s, e) => s + e.interestSaved, 0);

  // --- headline figures -----------------------------------------------------
  const unpaid = schedule.filter((r) => r.status !== 'paid');
  const firstUnpaid = unpaid.find((r) => !r.isFinal) ?? unpaid[0];
  const lastRow = schedule[schedule.length - 1];

  return {
    asOf,
    outstanding: asPaise(outstanding),
    currentEmi: asPaise(firstUnpaid?.emi ?? 0),
    remainingInstallments: unpaid.length,
    projectedCloseDate: lastRow?.dueDate ?? null,
    upfrontInterest: result.upfrontInterest,
    lastLenderCheckpoint: checkpoint ? { date: checkpoint.date, balance: checkpoint.balance } : null,
    isPaidOff: outstanding === 0 && unpaid.length === 0,
    priorEmis,
    totals: {
      emiPaid: asPaise(emiPaid),
      prepaid: asPaise(prepaidToDate),
      repaid: asPaise(emiPaid + prepaidToDate),
      principalRepaid: asPaise(principalCovered + prepaidToDate),
      interestPaid: asPaise(interestPaid),
      feesPaid: asPaise(prepaymentFees + charges),
      interestRemaining: asPaise(interestRemaining),
      totalInterest: asPaise(totalInterest),
      totalPayable: asPaise(totalEmi + prepaidApplied + result.upfrontInterest),
      interestSaved: asPaise(interestSaved),
    },
    schedule,
    prepaymentEffects,
    adjustmentEffects: result.adjustmentEffects,
    warnings,
  };
}

/** Total interest over the life of a schedule, including broken-period interest paid upfront. */
export function scheduleInterest(result: ScheduleResult): number {
  return result.rows.reduce((s, r) => s + r.interest, result.upfrontInterest as number);
}

/**
 * Interest saved by each prepayment, attributed incrementally in date order:
 * saved_j = interest(with prepayments before j) - interest(with prepayments up to j).
 * The parts add up to interest(without any) - interest(with all).
 */
function attributeSavings(
  terms: LoanTerms,
  facts: LoanFacts,
  full: ScheduleResult,
  fullInterest: number,
  options: ReplayOptions,
): PrepaymentEffect[] {
  const effects = full.prepaymentEffects;
  if (effects.length === 0) return [];
  if (options.skipAttribution) return effects.map((e) => ({ ...e, interestSaved: asPaise(0) }));

  const byId = new Map(facts.prepayments.map((p) => [p.id, p] as const));
  // Order of application (effects are emitted in replay order).
  const orderedIds = effects.map((e) => e.prepaymentId);
  const unapplied = facts.prepayments.filter((p) => !orderedIds.includes(p.id));
  const interestWith = (count: number) => {
    if (count === orderedIds.length) return fullInterest;
    const subset: Prepayment[] = orderedIds.slice(0, count).map((id) => byId.get(id)!);
    return scheduleInterest(buildSchedule(terms, { ...facts, prepayments: [...subset, ...unapplied] }));
  };

  const out: PrepaymentEffect[] = [];
  let previous = interestWith(0);
  for (let i = 0; i < effects.length; i++) {
    const current = interestWith(i + 1);
    out.push({ ...effects[i]!, interestSaved: asPaise(previous - current) });
    previous = current;
  }
  return out;
}

function toScheduleRow(row: ProjectedRow, paid: number, asOf: ISODate, priorEmis: number): ScheduleRow {
  let status: InstallmentStatus;
  if (paid >= row.emi && (row.emi > 0 || paid > 0 || row.dueDate <= asOf)) status = 'paid';
  else if (paid > 0) status = 'partial';
  else if (row.dueDate < asOf) status = 'overdue';
  else status = 'pending';
  return {
    seq: row.seq,
    number: row.seq + priorEmis,
    dueDate: row.dueDate,
    opening: row.opening,
    emi: row.emi,
    interest: row.interest,
    principal: row.principal,
    prepaid: row.prepaid,
    adjustment: row.adjustment,
    closing: row.closing,
    paidAmount: asPaise(paid),
    dueAmount: asPaise(Math.max(0, row.emi - paid)),
    status,
    pastDue: status !== 'paid' && row.dueDate < asOf,
    isFinal: row.isFinal,
  };
}

/**
 * Balance the projection gives at the end of `asOf`, assuming every EMI due on
 * or before it was paid on time. Unpaid EMIs are added back by the caller.
 */
function projectedBalanceAt(result: ScheduleResult, principal: Paise, asOf: ISODate): number {
  let balance: number = principal;
  for (const row of result.rows) {
    if (row.dueDate <= asOf) {
      balance = row.closing;
      continue;
    }
    // Current cycle: start from its opening and apply balance changes dated on or before asOf.
    if (row.periodStart > asOf && row.seq !== 1) return balance;
    balance = row.opening;
    for (const j of row.jumps) if (j.date <= asOf) balance += j.delta;
    return balance;
  }
  return balance;
}

function latestCheckpoint(facts: LoanFacts, asOf: ISODate): { date: ISODate; balance: Paise } | null {
  let best: { date: ISODate; balance: Paise } | null = null;
  for (const a of facts.adjustments) {
    if (a.asOfDate <= asOf && (!best || a.asOfDate >= best.date)) best = { date: a.asOfDate, balance: a.lenderBalance };
  }
  return best;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

