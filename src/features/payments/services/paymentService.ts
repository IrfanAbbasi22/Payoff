import { paymentsRepo, type StoredPayment } from '@/lib/db/queries/facts';
import type { EmiPayment, ISODate, LoanId } from '@/types/domain';
import { paymentInputSchema, type PaymentInput } from '../schemas/paymentSchemas';
import { formatINR } from '@/utils/format';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import { getLoanState, logActivity, recalcLoan } from '@/features/loans/services/loanService';

export interface RecordPaymentOptions {
  /** Save even though a payment with the same installment, date and amount exists. */
  allowPossibleDuplicate?: boolean;
}

async function validate(ctx: ServiceContext, input: PaymentInput, opts: RecordPaymentOptions, editingId?: string) {
  const parsed = paymentInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  if (v.paidOn > today(ctx)) {
    throw new ServiceError('FUTURE_DATE', 'Payment date cannot be in the future', { paidOn: 'Cannot be in the future' });
  }
  const state = await getLoanState(ctx, v.loanId);
  if (state.loan.status !== 'active') {
    throw new ServiceError('LOAN_NOT_ACTIVE', 'Payments can only be recorded on active loans');
  }
  const row = state.snapshot.schedule.find((r) => r.seq === v.installmentSeq);
  if (!row) {
    throw new ServiceError('UNKNOWN_INSTALLMENT', `EMI #${v.installmentSeq} is not in this loan's schedule`, { installmentSeq: 'Not in the schedule' });
  }
  const others = state.facts.payments.filter((p) => p.installmentSeq === v.installmentSeq && p.id !== editingId);
  const alreadyPaid = others.reduce((s, p) => s + p.amount, 0);
  const due = row.emi - alreadyPaid;
  if (v.amount > due) {
    throw new ServiceError(
      'OVERPAYMENT',
      due <= 0
        ? `EMI #${row.number} is already fully paid. Record extra money as a prepayment instead.`
        : `Only ${formatINR(due)} is due on EMI #${row.number}. Record anything above that as a prepayment.`,
      { amount: `Max ${formatINR(Math.max(0, due))}` },
    );
  }
  if (v.reference) {
    const clash = await paymentsRepo.findByReference(ctx.db, v.loanId, v.reference, editingId);
    if (clash) {
      throw new ServiceError('DUPLICATE_REFERENCE', `Reference ${v.reference} is already used by a payment on ${clash.paidOn}`, {
        reference: 'Already recorded',
      });
    }
  }
  if (!opts.allowPossibleDuplicate && others.some((p) => p.paidOn === v.paidOn && p.amount === v.amount)) {
    throw new ServiceError('POSSIBLE_DUPLICATE', `A payment of ${formatINR(v.amount)} on this date is already recorded for EMI #${row.number}`);
  }
  return { v, row, due };
}

export async function recordPayment(ctx: ServiceContext, input: PaymentInput, opts: RecordPaymentOptions = {}): Promise<string> {
  const { v, row, due } = await validate(ctx, input, opts);
  const id = ctx.newId();
  const payment: EmiPayment = {
    id,
    loanId: v.loanId as LoanId,
    installmentSeq: v.installmentSeq,
    paidOn: v.paidOn as ISODate,
    amount: v.amount as EmiPayment['amount'],
    charges: v.charges as EmiPayment['charges'],
    mode: v.mode,
    reference: v.reference,
    notes: v.notes,
  };
  await ctx.db.transaction(async (tx) => {
    await paymentsRepo.insert(tx, payment, timestamp(ctx));
    const full = v.amount === due;
    await logActivity(ctx, tx, {
      loanId: v.loanId,
      kind: full ? 'emi_paid' : 'emi_partial',
      occurredOn: v.paidOn,
      refTable: 'emi_payments',
      refId: id,
      summary: full
        ? `EMI #${row.number} paid: ${formatINR(v.amount)}`
        : `Partial payment on EMI #${row.number}: ${formatINR(v.amount)}, ${formatINR(due - v.amount)} still due`,
    });
    await recalcLoan(ctx, tx, v.loanId);
  });
  return id;
}

export async function updatePayment(ctx: ServiceContext, paymentId: string, input: PaymentInput, opts: RecordPaymentOptions = {}): Promise<void> {
  const before = await paymentsRepo.get(ctx.db, paymentId);
  if (!before) throw new ServiceError('NOT_FOUND', 'Payment not found');
  if (before.loanId !== input.loanId) throw new ServiceError('VALIDATION', 'A payment cannot be moved to another loan');
  const { v } = await validate(ctx, input, opts, paymentId);
  const after: EmiPayment = {
    ...before,
    installmentSeq: v.installmentSeq,
    paidOn: v.paidOn as ISODate,
    amount: v.amount as EmiPayment['amount'],
    charges: v.charges as EmiPayment['charges'],
    mode: v.mode,
    reference: v.reference,
    notes: v.notes,
  };
  await ctx.db.transaction(async (tx) => {
    await paymentsRepo.update(tx, after, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId: before.loanId,
      kind: 'payment_edited',
      occurredOn: today(ctx),
      refTable: 'emi_payments',
      refId: paymentId,
      summary: `Payment for EMI #${after.installmentSeq} edited: ${formatINR(before.amount)} on ${before.paidOn} → ${formatINR(after.amount)} on ${after.paidOn}`,
      payload: { before: strip(before), after },
    });
    await recalcLoan(ctx, tx, before.loanId);
  });
}

/** Soft delete: the row stays in the database with deleted_at set, and the activity log keeps what it was. */
export async function deletePayment(ctx: ServiceContext, paymentId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const before = await paymentsRepo.get(tx, paymentId);
    if (!before) throw new ServiceError('NOT_FOUND', 'Payment not found');
    await paymentsRepo.softDelete(tx, paymentId, timestamp(ctx));
    await logActivity(ctx, tx, {
      loanId: before.loanId,
      kind: 'payment_deleted',
      occurredOn: today(ctx),
      refTable: 'emi_payments',
      refId: paymentId,
      summary: `Payment of ${formatINR(before.amount)} for EMI #${before.installmentSeq} (${before.paidOn}) deleted`,
      payload: { before: strip(before) },
    });
    await recalcLoan(ctx, tx, before.loanId);
  });
}

function strip(p: StoredPayment): EmiPayment {
  const { createdAt: _c, updatedAt: _u, ...rest } = p;
  return rest;
}

/**
 * Backfill helper for loans added after they started: records a full payment
 * on its due date for every unpaid EMI due on or before `upTo` (default today).
 * Only for EMIs with nothing paid yet; partial ones are left for the user.
 */
export async function markPastEmisPaid(
  ctx: ServiceContext,
  loanId: string,
  mode: EmiPayment['mode'] = 'auto_debit',
  upTo?: ISODate,
): Promise<number> {
  const state = await getLoanState(ctx, loanId);
  if (state.loan.status !== 'active') throw new ServiceError('LOAN_NOT_ACTIVE', 'Payments can only be recorded on active loans');
  const limit = upTo ?? today(ctx);
  const rows = state.snapshot.schedule.filter((r) => r.dueDate <= limit && r.paidAmount === 0 && r.emi > 0);
  if (rows.length === 0) return 0;
  await ctx.db.transaction(async (tx) => {
    for (const r of rows) {
      await paymentsRepo.insert(
        tx,
        {
          id: ctx.newId(),
          loanId: loanId as LoanId,
          installmentSeq: r.seq,
          paidOn: r.dueDate,
          amount: r.emi,
          charges: 0 as EmiPayment['charges'],
          mode,
          reference: null,
          notes: 'Marked paid in bulk',
        },
        timestamp(ctx),
      );
    }
    await logActivity(ctx, tx, {
      loanId,
      kind: 'emi_paid',
      occurredOn: limit,
      refTable: 'emi_payments',
      refId: null,
      summary: `${rows.length} past EMI${rows.length === 1 ? '' : 's'} (#${rows[0]!.number}–#${rows[rows.length - 1]!.number}) marked paid on their due dates`,
    });
    await recalcLoan(ctx, tx, loanId);
  });
  return rows.length;
}
