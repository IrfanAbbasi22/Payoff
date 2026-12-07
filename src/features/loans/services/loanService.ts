import { activitiesRepo, type Activity, type ActivityKind } from '@/lib/db/queries/activities';
import { loadFacts, prepaymentsRepo, type StoredPayment } from '@/lib/db/queries/facts';
import { installmentsRepo } from '@/lib/db/queries/installments';
import { loansRepo, type StoredLoan } from '@/lib/db/queries/loans';
import type { SqlDb } from '@/lib/db/sql';
import type { ISODate, LoanFacts, LoanId, LoanSnapshot } from '@/types/domain';
import { loanInputSchema, type LoanInput } from '../schemas/loanSchemas';
import { replayLoan } from '@/lib/engine/snapshot';
import { formatINR } from '@/utils/format';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';

export interface LoanState {
  loan: StoredLoan;
  facts: LoanFacts & { payments: StoredPayment[] };
  snapshot: LoanSnapshot;
}

export async function logActivity(
  ctx: ServiceContext,
  db: SqlDb,
  a: Omit<Activity, 'id' | 'createdAt' | 'payload'> & { payload?: unknown },
): Promise<void> {
  await activitiesRepo.add(db, { ...a, payload: a.payload ?? null, id: ctx.newId(), createdAt: timestamp(ctx) });
}

/**
 * Replay one loan from its stored terms and facts, then refresh the derived
 * tables (installment projection, prepayment snapshots). Call inside the same
 * transaction as the write that triggered it.
 */
export async function recalcLoan(ctx: ServiceContext, db: SqlDb, loanId: string): Promise<LoanState> {
  const loan = await loansRepo.get(db, loanId);
  if (!loan) throw new ServiceError('NOT_FOUND', 'Loan not found');
  const facts = await loadFacts(db, loanId);
  const snapshot = replayLoan(loan, facts, today(ctx));
  await installmentsRepo.replaceForLoan(db, loanId, visibleSchedule(loan, snapshot));
  await prepaymentsRepo.saveEffects(db, snapshot.prepaymentEffects);
  return { loan, facts, snapshot: withClosure(loan, snapshot) };
}

/** Read-only state for one loan (no writes). */
export async function getLoanState(ctx: ServiceContext, loanId: string): Promise<LoanState> {
  const loan = await loansRepo.get(ctx.db, loanId);
  if (!loan) throw new ServiceError('NOT_FOUND', 'Loan not found');
  const facts = await loadFacts(ctx.db, loanId);
  return { loan, facts, snapshot: withClosure(loan, replayLoan(loan, facts, today(ctx))) };
}

export async function listLoanStates(ctx: ServiceContext): Promise<LoanState[]> {
  const loans = await loansRepo.list(ctx.db);
  const asOf = today(ctx);
  const states: LoanState[] = [];
  for (const loan of loans) {
    const facts = await loadFacts(ctx.db, loan.id);
    states.push({ loan, facts, snapshot: withClosure(loan, replayLoan(loan, facts, asOf)) });
  }
  return states;
}

export async function createLoan(ctx: ServiceContext, input: LoanInput): Promise<LoanId> {
  const parsed = loanInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  const id = ctx.newId() as LoanId;
  await ctx.db.transaction(async (tx) => {
    await loansRepo.insert(
      tx,
      {
        ...v,
        id,
        originalAmount: v.originalAmount as never,
        principal: v.principal as never,
        annualRate: v.annualRate as never,
        emi: v.emi as never,
        startDate: v.startDate as ISODate,
        firstEmiDate: v.firstEmiDate as ISODate,
        priorEmis: v.priorEmis ?? null,
        status: 'active',
        closedOn: null,
        closureKind: null,
      },
      timestamp(ctx),
    );
    const rate = `${(v.annualRate / 100).toFixed(2)}%`;
    await logActivity(ctx, tx, {
      loanId: id,
      kind: 'loan_created',
      occurredOn: v.startDate,
      refTable: 'loans',
      refId: id,
      summary:
        v.priorEmis != null
          ? `Added part-way: ${formatINR(v.principal)} left at ${rate} with ${v.tenureMonths} EMIs to go, ${v.priorEmis} of ${v.priorEmis + v.tenureMonths} EMIs already paid`
          : `Loan of ${formatINR(v.principal)} at ${rate} for ${v.tenureMonths} months`,
    });
    await recalcLoan(ctx, tx, id);
  });
  return id;
}

const TERM_FIELDS = [
  'priorEmis',
  'principal',
  'annualRate',
  'interestType',
  'tenureMonths',
  'emi',
  'emiDay',
  'startDate',
  'firstEmiDate',
  'emiRounding',
  'prepayAccrual',
  'brokenPeriod',
] as const;

export async function updateLoan(ctx: ServiceContext, loanId: string, input: LoanInput): Promise<void> {
  const parsed = loanInputSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error.issues);
  const v = parsed.data;
  await ctx.db.transaction(async (tx) => {
    const before = await loansRepo.get(tx, loanId);
    if (!before) throw new ServiceError('NOT_FOUND', 'Loan not found');
    const after = {
      ...before,
      ...v,
      originalAmount: v.originalAmount as never,
      principal: v.principal as never,
      annualRate: v.annualRate as never,
      emi: v.emi as never,
      startDate: v.startDate as ISODate,
      firstEmiDate: v.firstEmiDate as ISODate,
      // Whether a loan was added part-way is fixed when it is created; edits keep it.
      priorEmis: before.priorEmis === null ? null : (v.priorEmis ?? before.priorEmis),
    };
    const changed: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of [...TERM_FIELDS, 'name', 'lender', 'category', 'originalAmount', 'notes'] as const) {
      if (before[key] !== after[key]) changed[key] = { from: before[key], to: after[key] };
    }
    if (Object.keys(changed).length === 0) return;
    await loansRepo.update(tx, after, timestamp(ctx));
    const termsChanged = TERM_FIELDS.some((k) => k in changed);
    await logActivity(ctx, tx, {
      loanId,
      kind: 'emi' in changed ? 'emi_changed' : 'loan_edited',
      occurredOn: today(ctx),
      refTable: 'loans',
      refId: loanId,
      summary: termsChanged
        ? `Loan terms edited (${Object.keys(changed).join(', ')}); schedule recalculated`
        : `Details edited (${Object.keys(changed).join(', ')})`,
      payload: changed,
    });
    await recalcLoan(ctx, tx, loanId);
  });
}

export async function setArchived(ctx: ServiceContext, loanId: string, archived: boolean): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const loan = await loansRepo.get(tx, loanId);
    if (!loan) throw new ServiceError('NOT_FOUND', 'Loan not found');
    if (loan.status === 'closed') throw new ServiceError('LOAN_NOT_ACTIVE', 'Closed loans stay closed; reopen it first');
    const status = archived ? 'archived' : 'active';
    if (loan.status === status) return;
    await loansRepo.update(tx, { ...loan, status }, timestamp(ctx));
    const kind: ActivityKind = archived ? 'loan_archived' : 'loan_unarchived';
    await logActivity(ctx, tx, {
      loanId,
      kind,
      occurredOn: today(ctx),
      refTable: 'loans',
      refId: loanId,
      summary: archived ? 'Loan archived' : 'Loan restored from archive',
    });
  });
}

/**
 * Permanently delete a loan and everything recorded against it. The UI
 * confirms first; archiving is the non-destructive alternative.
 */
export async function deleteLoan(ctx: ServiceContext, loanId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const loan = await loansRepo.get(tx, loanId);
    if (!loan) throw new ServiceError('NOT_FOUND', 'Loan not found');
    await loansRepo.remove(tx, loanId, timestamp(ctx));
  });
}

/** Closed loans show no EMIs after their closure date (paid ones are always kept). */
function visibleSchedule(loan: StoredLoan, snapshot: LoanSnapshot): LoanSnapshot['schedule'] {
  if (loan.status !== 'closed' || !loan.closedOn) return snapshot.schedule;
  const closedOn = loan.closedOn;
  return snapshot.schedule.filter((r) => r.dueDate <= closedOn || r.paidAmount > 0);
}

function withClosure(loan: StoredLoan, snapshot: LoanSnapshot): LoanSnapshot {
  if (loan.status !== 'closed') return snapshot;
  const schedule = visibleSchedule(loan, snapshot);
  return {
    ...snapshot,
    schedule,
    outstanding: 0 as LoanSnapshot['outstanding'],
    currentEmi: 0 as LoanSnapshot['currentEmi'],
    remainingInstallments: 0,
    projectedCloseDate: loan.closedOn,
    isPaidOff: true,
  };
}
