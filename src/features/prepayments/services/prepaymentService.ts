import { prepaymentsRepo } from '@/lib/db/queries/facts';
import type { ISODate, LoanId, Paise, Prepayment, PrepaymentEffect, PrepaymentImpact } from '@/types/domain';
import { prepaymentInputSchema, type PrepaymentInput } from '../schemas/prepaymentSchemas';
import { comparePrepayment } from '@/lib/engine/prepayment';
import { replayLoan } from '@/lib/engine/snapshot';
import { formatINR, formatMonths } from '@/utils/format';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import { getLoanState, logActivity, recalcLoan, type LoanState } from '@/features/loans/services/loanService';

export interface RecordPrepaymentOptions {
  /** Save even though a prepayment with the same date and amount exists. */
  allowPossibleDuplicate?: boolean;
}

export const STRATEGY_LABEL: Record<Prepayment['strategy'], string> = {
  reduce_emi: 'reduce EMI',
  reduce_tenure: 'reduce tenure',
};

/**
 * Side-by-side impact of a prepayment that is not saved yet. Pure: works on
 * the in-memory loan state, so screens can call it on every keystroke. When
 * editing, pass the prepayment's id so its current version is left out.
 */
export function previewPrepayment(
  state: LoanState,
  draft: { effectiveDate: ISODate; amount: Paise; fee?: Paise },
  asOf: ISODate,
  excludeId?: string,
): PrepaymentImpact {
  const facts = excludeId ? { ...state.facts, prepayments: state.facts.prepayments.filter((p) => p.id !== excludeId) } : state.facts;
  return comparePrepayment(state.loan, facts, draft, asOf);
}

/** Principal the engine expects on `date` before any prepayment on that date (cap for a new prepayment). */
export function maxPrepayment(state: LoanState, date: ISODate, asOf: ISODate, excludeId?: string): Paise {
  const impact = previewPrepayment(state, { effectiveDate: date, amount: 1 as Paise }, asOf, excludeId);
  return impact.before.outstanding;
}

async function validate(ctx: ServiceContext, input: PrepaymentInput, opts: RecordPrepaymentOptions, editingId?: string) {
  const parsed = prepaymentInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  const asOf = today(ctx);
  if (v.effectiveDate > asOf) {
    throw new ServiceError('FUTURE_DATE', 'Prepayment date cannot be in the future. Try the simulator for planned ones.', {
      effectiveDate: 'Cannot be in the future',
    });
  }
  const state = await getLoanState(ctx, v.loanId);
  if (state.loan.status !== 'active') throw new ServiceError('LOAN_NOT_ACTIVE', 'Prepayments can only be recorded on active loans');
  if (v.effectiveDate < state.loan.startDate) {
    throw new ServiceError('VALIDATION', 'Prepayment date is before the loan started', { effectiveDate: 'Before the loan start date' });
  }

  const prepayment: Prepayment = {
    id: editingId ?? ctx.newId(),
    loanId: v.loanId as LoanId,
    effectiveDate: v.effectiveDate as ISODate,
    amount: v.amount as Paise,
    fee: v.fee as Paise,
    strategy: v.strategy,
    mode: v.mode,
    reference: v.reference,
    notes: v.notes,
  };
  const others = state.facts.prepayments.filter((p) => p.id !== editingId);
  const trial = replayLoan(state.loan, { ...state.facts, prepayments: [...others, prepayment] }, asOf);
  for (const w of trial.warnings) {
    if (w.code === 'PREPAY_EXCEEDS_OUTSTANDING' && w.prepaymentId === prepayment.id) {
      const max = v.amount - w.excess;
      throw new ServiceError('OVERPAYMENT', `Only ${formatINR(max)} principal is outstanding on that date. Close the loan to record a full payoff.`, {
        amount: `Max ${formatINR(max)}`,
      });
    }
    if (w.code === 'FACT_AFTER_LOAN_END' && w.id === prepayment.id) {
      throw new ServiceError('VALIDATION', 'The loan is already fully repaid by that date', { effectiveDate: 'After the last EMI' });
    }
  }

  if (v.reference) {
    const clash = await prepaymentsRepo.findByReference(ctx.db, v.loanId, v.reference, editingId);
    if (clash) {
      throw new ServiceError('DUPLICATE_REFERENCE', `Reference ${v.reference} is already used by a prepayment on ${clash.effectiveDate}`, {
        reference: 'Already recorded',
      });
    }
  }
  if (!opts.allowPossibleDuplicate && others.some((p) => p.effectiveDate === v.effectiveDate && p.amount === v.amount)) {
    throw new ServiceError('POSSIBLE_DUPLICATE', `A prepayment of ${formatINR(v.amount)} on this date is already recorded`);
  }
  return prepayment;
}

function describe(e: PrepaymentEffect | undefined, p: Prepayment): string {
  const head = `Prepaid ${formatINR(p.amount)} (${STRATEGY_LABEL[p.strategy]})`;
  if (!e) return head;
  if (e.principalAfter === 0) return `${head}: loan fully repaid`;
  const change =
    e.emiAfter !== e.emiBefore
      ? `EMI ${formatINR(e.emiBefore)} → ${formatINR(e.emiAfter)}`
      : `${formatMonths(Math.max(0, e.remainingBefore - e.remainingAfter))} shorter`;
  return `${head}: ${change}, about ${formatINR(e.interestSaved, { decimals: 'never' })} interest saved`;
}

export async function recordPrepayment(ctx: ServiceContext, input: PrepaymentInput, opts: RecordPrepaymentOptions = {}): Promise<string> {
  const prepayment = await validate(ctx, input, opts);
  await ctx.db.transaction(async (tx) => {
    await insertPrepayment(ctx, tx, prepayment);
  });
  return prepayment.id;
}

/** Shared with loan closure, which records the payoff as a final prepayment. */
export async function insertPrepayment(
  ctx: ServiceContext,
  tx: ServiceContext['db'],
  prepayment: Prepayment,
  summary?: (e: PrepaymentEffect | undefined) => string,
): Promise<LoanState> {
  await prepaymentsRepo.insert(tx, prepayment, timestamp(ctx));
  const state = await recalcLoan(ctx, tx, prepayment.loanId);
  const effect = state.snapshot.prepaymentEffects.find((e) => e.prepaymentId === prepayment.id);
  await logActivity(ctx, tx, {
    loanId: prepayment.loanId,
    kind: 'prepayment',
    occurredOn: prepayment.effectiveDate,
    refTable: 'prepayments',
    refId: prepayment.id,
    summary: summary ? summary(effect) : describe(effect, prepayment),
    payload: effect ?? null,
  });
  return state;
}

export async function updatePrepayment(
  ctx: ServiceContext,
  prepaymentId: string,
  input: PrepaymentInput,
  opts: RecordPrepaymentOptions = {},
): Promise<void> {
  const before = await prepaymentsRepo.get(ctx.db, prepaymentId);
  if (!before) throw new ServiceError('NOT_FOUND', 'Prepayment not found');
  if (before.loanId !== input.loanId) throw new ServiceError('VALIDATION', 'A prepayment cannot be moved to another loan');
  const after = await validate(ctx, input, opts, prepaymentId);
  await ctx.db.transaction(async (tx) => {
    await prepaymentsRepo.update(tx, after, timestamp(ctx));
    const state = await recalcLoan(ctx, tx, before.loanId);
    const effect = state.snapshot.prepaymentEffects.find((e) => e.prepaymentId === prepaymentId);
    await logActivity(ctx, tx, {
      loanId: before.loanId,
      kind: 'prepayment_edited',
      occurredOn: today(ctx),
      refTable: 'prepayments',
      refId: prepaymentId,
      summary: `Prepayment edited: ${formatINR(before.amount)} on ${before.effectiveDate} (${STRATEGY_LABEL[before.strategy]}) → ${formatINR(after.amount)} on ${after.effectiveDate} (${STRATEGY_LABEL[after.strategy]}); schedule recalculated`,
      payload: { before, after, effect: effect ?? null },
    });
  });
}

/** Soft delete; the schedule is rebuilt without it and the activity log keeps the record. */
export async function deletePrepayment(ctx: ServiceContext, prepaymentId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const before = await prepaymentsRepo.get(tx, prepaymentId);
    if (!before) throw new ServiceError('NOT_FOUND', 'Prepayment not found');
    await prepaymentsRepo.softDelete(tx, prepaymentId, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId: before.loanId,
      kind: 'prepayment_deleted',
      occurredOn: today(ctx),
      refTable: 'prepayments',
      refId: prepaymentId,
      summary: `Prepayment of ${formatINR(before.amount)} on ${before.effectiveDate} deleted; schedule recalculated`,
      payload: { before },
    });
    await recalcLoan(ctx, tx, before.loanId);
  });
}
