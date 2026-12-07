import { loansRepo } from '@/lib/db/queries/loans';
import type { ClosureKind, ISODate, LoanId, Paise, Prepayment } from '@/types/domain';
import { closureInputSchema, type ClosureInput } from '../schemas/loanSchemas';
import { formatINR } from '@/utils/format';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import { getLoanState, logActivity, recalcLoan } from './loanService';
import { maxPrepayment, insertPrepayment } from '@/features/prepayments/services/prepaymentService';

export const CLOSURE_LABEL: Record<ClosureKind, string> = {
  natural: 'All EMIs paid',
  foreclosure: 'Foreclosed (paid off early)',
  settlement: 'Settled with lender',
  manual: 'Closed (other)',
};

/**
 * Close a loan. For a foreclosure or settlement, the amount paid toward
 * principal is recorded as a final prepayment (charges and part-month
 * interest go in `fee`), so the history and interest saved stay correct.
 */
export async function closeLoan(ctx: ServiceContext, input: ClosureInput): Promise<void> {
  const parsed = closureInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  if (v.closedOn > today(ctx)) throw new ServiceError('FUTURE_DATE', 'Closure date cannot be in the future', { closedOn: 'Cannot be in the future' });
  const state = await getLoanState(ctx, v.loanId);
  if (state.loan.status === 'closed') throw new ServiceError('LOAN_NOT_ACTIVE', 'This loan is already closed');
  if (v.closedOn < state.loan.startDate) throw new ServiceError('VALIDATION', 'Closure date is before the loan started', { closedOn: 'Before the loan start date' });

  const closedOn = v.closedOn as ISODate;
  let prepayment: Prepayment | null = null;
  if (v.finalPayment > 0 || v.fee > 0) {
    const max = maxPrepayment(state, closedOn, today(ctx));
    if (v.finalPayment > max) {
      throw new ServiceError('OVERPAYMENT', `Only ${formatINR(max)} principal is outstanding on that date. Put the rest under charges and interest.`, {
        finalPayment: `Max ${formatINR(max)}`,
      });
    }
    if (v.finalPayment > 0) {
      prepayment = {
        id: ctx.newId(),
        loanId: v.loanId as LoanId,
        effectiveDate: closedOn,
        amount: v.finalPayment as Paise,
        fee: v.fee as Paise,
        strategy: 'reduce_tenure',
        mode: v.mode,
        reference: v.reference,
        notes: v.notes ?? 'Final payment at closure',
      };
    }
  }

  await ctx.db.transaction(async (tx) => {
    if (prepayment) {
      const p = prepayment;
      await insertPrepayment(ctx, tx, p, (e) =>
        `Final payment ${formatINR(p.amount)}${p.fee ? ` + ${formatINR(p.fee)} charges/interest` : ''} to close the loan` +
        (e && e.interestSaved > 0 ? `; about ${formatINR(e.interestSaved, { decimals: 'never' })} interest saved` : ''),
      );
    }
    await loansRepo.update(tx, { ...state.loan, status: 'closed', closedOn, closureKind: v.kind }, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId: v.loanId,
      kind: 'loan_closed',
      occurredOn: closedOn,
      refTable: 'loans',
      refId: v.loanId,
      summary: `Loan closed: ${CLOSURE_LABEL[v.kind]}`,
      payload: { kind: v.kind, finalPayment: v.finalPayment, fee: v.fee, notes: v.notes },
    });
    await recalcLoan(ctx, tx, v.loanId);
  });
}

/** Undo a closure (e.g. closed by mistake). A final payment recorded at closure stays as a prepayment. */
export async function reopenLoan(ctx: ServiceContext, loanId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const loan = await loansRepo.get(tx, loanId);
    if (!loan) throw new ServiceError('NOT_FOUND', 'Loan not found');
    if (loan.status !== 'closed') return;
    await loansRepo.update(tx, { ...loan, status: 'active', closedOn: null, closureKind: null }, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId,
      kind: 'loan_reopened',
      occurredOn: today(ctx),
      refTable: 'loans',
      refId: loanId,
      summary: 'Loan reopened',
    });
    await recalcLoan(ctx, tx, loanId);
  });
}
