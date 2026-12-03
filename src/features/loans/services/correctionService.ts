import { adjustmentsRepo, termsChangesRepo } from '@/lib/db/queries/facts';
import type { BalanceAdjustment, BasisPoints, ISODate, LoanId, Paise, TermsChange } from '@/types/domain';
import { balanceCorrectionInputSchema, termsChangeInputSchema, type BalanceCorrectionInput, type TermsChangeInput } from '../schemas/loanSchemas';
import { replayLoan } from '@/lib/engine/snapshot';
import { formatINR, formatPercentBp } from '@/utils/format';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import { getLoanState, logActivity, recalcLoan, type LoanState } from './loanService';

async function activeLoan(ctx: ServiceContext, loanId: string, date: string, field: string): Promise<LoanState> {
  if (date > today(ctx)) throw new ServiceError('FUTURE_DATE', 'Date cannot be in the future', { [field]: 'Cannot be in the future' });
  const state = await getLoanState(ctx, loanId);
  if (state.loan.status !== 'active') throw new ServiceError('LOAN_NOT_ACTIVE', 'Only active loans can be corrected');
  if (date < state.loan.startDate) throw new ServiceError('VALIDATION', 'Date is before the loan started', { [field]: 'Before the loan start date' });
  return state;
}

/** What the app calculates the principal to be on `date`, before any correction on that date. */
export function calculatedBalanceOn(state: LoanState, date: ISODate, asOf: ISODate): Paise {
  const probe: BalanceAdjustment = {
    id: '__probe__',
    loanId: state.loan.id,
    asOfDate: date,
    lenderBalance: 0 as Paise,
    thenKeep: 'emi',
    source: 'other',
    reason: null,
  };
  const snap = replayLoan(state.loan, { ...state.facts, adjustments: [...state.facts.adjustments, probe] }, asOf, { skipAttribution: true });
  return snap.adjustmentEffects.find((e) => e.adjustmentId === probe.id)?.calculatedBalance ?? snap.outstanding;
}

/**
 * Record the outstanding principal the lender shows on a date. The engine
 * treats it as a checkpoint: everything after follows the lender's figure.
 */
export async function recordBalanceCorrection(ctx: ServiceContext, input: BalanceCorrectionInput): Promise<string> {
  const parsed = balanceCorrectionInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  const state = await activeLoan(ctx, v.loanId, v.asOfDate, 'asOfDate');
  const calculated = calculatedBalanceOn(state, v.asOfDate as ISODate, today(ctx));
  const adjustment: BalanceAdjustment = {
    id: ctx.newId(),
    loanId: v.loanId as LoanId,
    asOfDate: v.asOfDate as ISODate,
    lenderBalance: v.lenderBalance as Paise,
    thenKeep: v.thenKeep,
    source: v.source,
    reason: v.reason,
  };
  await ctx.db.transaction(async (tx) => {
    await adjustmentsRepo.insert(tx, adjustment, calculated, timestamp(ctx));
    const after = await recalcLoan(ctx, tx, v.loanId);
    const delta = v.lenderBalance - calculated;
    await logActivity(ctx, tx, {
      loanId: v.loanId,
      kind: 'balance_adjusted',
      occurredOn: v.asOfDate,
      refTable: 'balance_adjustments',
      refId: adjustment.id,
      summary:
        `Lender balance ${formatINR(v.lenderBalance)} recorded (app had ${formatINR(calculated)}, ` +
        `${delta >= 0 ? '+' : '−'}${formatINR(Math.abs(delta))}); ` +
        (v.thenKeep === 'emi' ? `EMI kept, ${after.snapshot.remainingInstallments} EMIs left` : `end date kept, EMI now ${formatINR(after.snapshot.currentEmi)}`),
      payload: { adjustment, calculated },
    });
  });
  return adjustment.id;
}

export async function deleteBalanceCorrection(ctx: ServiceContext, adjustmentId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const before = await adjustmentsRepo.get(tx, adjustmentId);
    if (!before) throw new ServiceError('NOT_FOUND', 'Correction not found');
    await adjustmentsRepo.remove(tx, adjustmentId, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId: before.loanId,
      kind: 'balance_adjustment_removed',
      occurredOn: today(ctx),
      refTable: 'balance_adjustments',
      refId: adjustmentId,
      summary: `Balance correction of ${formatINR(before.lenderBalance)} on ${before.asOfDate} removed; schedule recalculated`,
      payload: { before },
    });
    await recalcLoan(ctx, tx, before.loanId);
  });
}

/** Rate change (floating rate, renegotiation) and/or new EMI from a date. */
export async function recordTermsChange(ctx: ServiceContext, input: TermsChangeInput): Promise<string> {
  const parsed = termsChangeInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  const state = await activeLoan(ctx, v.loanId, v.effectiveDate, 'effectiveDate');
  if (state.loan.interestType === 'flat') {
    throw new ServiceError('VALIDATION', 'Rate and EMI changes are only supported on reducing-balance loans. Edit the loan instead.');
  }
  const change: TermsChange = {
    id: ctx.newId(),
    loanId: v.loanId as LoanId,
    effectiveDate: v.effectiveDate as ISODate,
    newRate: v.newRate as BasisPoints | null,
    newEmi: v.newEmi as Paise | null,
    reason: v.reason,
  };
  const trial = replayLoan(state.loan, { ...state.facts, termsChanges: [...state.facts.termsChanges, change] }, today(ctx), { skipAttribution: true });
  if (trial.warnings.some((w) => w.code === 'EMI_BELOW_INTEREST')) {
    throw new ServiceError('VALIDATION', 'That EMI does not cover the monthly interest', { newEmi: 'Too low for this rate' });
  }
  await ctx.db.transaction(async (tx) => {
    await termsChangesRepo.insert(tx, change, timestamp(ctx));
    const after = await recalcLoan(ctx, tx, v.loanId);
    const parts = [
      change.newRate !== null ? `rate ${formatPercentBp(change.newRate)}` : null,
      change.newEmi !== null ? `EMI ${formatINR(change.newEmi)}` : null,
    ].filter(Boolean);
    await logActivity(ctx, tx, {
      loanId: v.loanId,
      kind: 'terms_changed',
      occurredOn: v.effectiveDate,
      refTable: 'terms_changes',
      refId: change.id,
      summary: `Terms changed from ${v.effectiveDate}: ${parts.join(', ')}; ${after.snapshot.remainingInstallments} EMIs left`,
      payload: change,
    });
  });
  return change.id;
}

export async function deleteTermsChange(ctx: ServiceContext, changeId: string, loanId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const state = await getLoanState({ ...ctx, db: tx }, loanId);
    const before = state.facts.termsChanges.find((t) => t.id === changeId);
    if (!before) throw new ServiceError('NOT_FOUND', 'Change not found');
    await termsChangesRepo.remove(tx, changeId, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId,
      kind: 'terms_change_removed',
      occurredOn: today(ctx),
      refTable: 'terms_changes',
      refId: changeId,
      summary: `Terms change from ${before.effectiveDate} removed; schedule recalculated`,
      payload: { before },
    });
    await recalcLoan(ctx, tx, loanId);
  });
}
