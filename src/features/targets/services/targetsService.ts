import { depositsRepo, pausesRepo, payoutsRepo, targetsRepo } from '@/lib/db/queries/targets';
import type { SqlDb } from '@/lib/db/sql';
import { summarizeTarget, summarizeTargets } from '@/lib/engine/targets';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import type { ISODate } from '@/types/domain';
import type { DepositKind, Target, TargetDeposit, TargetsState, TargetSummary } from '@/types/targets';
import {
  depositInputSchema,
  extraInputSchema,
  targetInputSchema,
  type DepositInput,
  type ExtraInput,
  type TargetInput,
} from '../schemas/targetSchemas';

export type { TargetInput } from '../schemas/targetSchemas';

type Schema<T> = { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } };

function parse<T>(schema: Schema<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw validationError(r.error.issues);
  return r.data;
}

/** The id of a period's deposit row: the same on every device, so two recordings of one period merge. */
export const periodDepositId = (targetId: string, seq: number) => `${targetId}#${seq}`;

export async function targetOrThrow(db: SqlDb, id: string): Promise<Target> {
  const t = await targetsRepo.get(db, id);
  if (!t) throw new ServiceError('NOT_FOUND', 'Target not found');
  return t;
}

async function openTargetOrThrow(db: SqlDb, id: string): Promise<Target> {
  const t = await targetOrThrow(db, id);
  if (t.archivedOn) throw new ServiceError('TARGET_ARCHIVED', 'This target is archived. Restore it to record money.');
  return t;
}

/** One target worked out as of today, read through `db` (a transaction's handle inside one). */
export async function loadSummary(ctx: ServiceContext, db: SqlDb, target: Target): Promise<TargetSummary> {
  const [deposits, pauses, payouts] = await Promise.all([
    depositsRepo.listForTarget(db, target.id),
    pausesRepo.listForTarget(db, target.id),
    payoutsRepo.listForTarget(db, target.id),
  ]);
  return summarizeTarget(target, deposits, pauses, payouts, today(ctx));
}

function fields(v: ReturnType<typeof targetInputSchema.parse>) {
  return {
    name: v.name,
    kind: v.kind,
    frequency: v.frequency,
    startDate: v.startDate as ISODate,
    count: v.count,
    startAmount: v.startAmount,
    step: v.kind === 'flat' ? 0 : v.step,
    goalTotal: v.kind === 'goal' ? v.goalTotal : null,
    missedRule: v.missedRule,
    accountLabel: v.accountLabel,
    allocDueId: v.allocDueId,
    allocLoanId: v.allocDueId ? null : v.allocLoanId,
    color: v.color,
    icon: v.icon,
    notes: v.notes,
  };
}

export async function createTarget(ctx: ServiceContext, input: TargetInput): Promise<string> {
  const v = parse(targetInputSchema, input);
  const id = ctx.newId();
  const now = timestamp(ctx);
  await targetsRepo.insert(ctx.db, { id, ...fields(v), archivedOn: null, createdAt: now, updatedAt: now });
  return id;
}

/**
 * Edit a target. Once a period is recorded the start date and frequency stay,
 * so recorded periods keep their dates, and the plan can't end before the
 * last recorded period. Recorded periods keep their planned amounts.
 */
export async function updateTarget(ctx: ServiceContext, id: string, input: TargetInput): Promise<void> {
  const v = parse(targetInputSchema, input);
  await ctx.db.transaction(async (tx) => {
    const before = await targetOrThrow(tx, id);
    const recorded = (await depositsRepo.listForTarget(tx, id)).filter((d) => d.seq !== null);
    if (recorded.length > 0) {
      if (v.startDate !== before.startDate) throw new ServiceError('VALIDATION', 'The start date is fixed once a deposit is recorded', { startDate: 'Fixed once a deposit is recorded' });
      if (v.frequency !== before.frequency) throw new ServiceError('VALIDATION', 'How often is fixed once a deposit is recorded', { frequency: 'Fixed once a deposit is recorded' });
      const last = Math.max(...recorded.map((d) => d.seq!));
      if (v.count < last) throw new ServiceError('VALIDATION', `Deposit ${last} is already recorded`, { count: `At least ${last} deposits` });
    }
    await targetsRepo.update(tx, { ...before, ...fields(v), updatedAt: timestamp(ctx) });
  });
}

async function recordPeriod(ctx: ServiceContext, targetId: string, seq: number, kind: Exclude<DepositKind, 'extra'>, input: DepositInput = {}): Promise<void> {
  const v = parse(depositInputSchema, input);
  const paidOn = (v.paidOn ?? today(ctx)) as ISODate;
  if (paidOn > today(ctx)) throw new ServiceError('FUTURE_DATE', 'The date cannot be in the future', { paidOn: 'Cannot be in the future' });
  await ctx.db.transaction(async (tx) => {
    const target = await openTargetOrThrow(tx, targetId);
    const id = periodDepositId(targetId, seq);
    // The planned amount as it stands without this period's own record, so recording again uses the same figure.
    const others = (await depositsRepo.listForTarget(tx, targetId)).filter((d) => d.id !== id);
    const pauses = await pausesRepo.listForTarget(tx, targetId);
    const period = summarizeTarget(target, others, pauses, [], today(ctx)).periods.find((p) => p.seq === seq);
    if (!period) throw new ServiceError('VALIDATION', `There is no deposit ${seq} in this plan`);
    const existing = await depositsRepo.get(tx, id);
    const now = timestamp(ctx);
    const deposit: TargetDeposit = {
      id,
      targetId,
      seq,
      kind,
      planned: period.planned,
      amount: kind === 'period' ? (v.amount ?? period.planned) : 0,
      paidOn,
      source: null,
      note: null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await depositsRepo.upsert(tx, deposit);
  });
}

/** Mark a period paid: the planned amount unless another is given, today unless a date is given. */
export function markPaid(ctx: ServiceContext, targetId: string, seq: number, input: DepositInput = {}): Promise<void> {
  return recordPeriod(ctx, targetId, seq, 'period', input);
}

/** A period not paid: its amount follows the target's missed rule. */
export function markMissed(ctx: ServiceContext, targetId: string, seq: number): Promise<void> {
  return recordPeriod(ctx, targetId, seq, 'missed');
}

/** A period left out on purpose: its amount is dropped. */
export function markSkipped(ctx: ServiceContext, targetId: string, seq: number): Promise<void> {
  return recordPeriod(ctx, targetId, seq, 'skipped');
}

/** Undo whatever was recorded for a period. */
export async function clearPeriod(ctx: ServiceContext, targetId: string, seq: number): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await openTargetOrThrow(tx, targetId);
    const id = periodDepositId(targetId, seq);
    if (!(await depositsRepo.get(tx, id))) return;
    await depositsRepo.remove(tx, id, timestamp(ctx));
  });
}

export async function addExtra(ctx: ServiceContext, targetId: string, input: ExtraInput): Promise<string> {
  const v = parse(extraInputSchema, input);
  if (v.paidOn > today(ctx)) throw new ServiceError('FUTURE_DATE', 'The date cannot be in the future', { paidOn: 'Cannot be in the future' });
  return ctx.db.transaction(async (tx) => {
    await openTargetOrThrow(tx, targetId);
    const now = timestamp(ctx);
    const id = ctx.newId();
    await depositsRepo.upsert(tx, { id, targetId, seq: null, kind: 'extra', planned: null, amount: v.amount, paidOn: v.paidOn as ISODate, source: v.source, note: v.note, createdAt: now, updatedAt: now });
    return id;
  });
}

export async function deleteExtra(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const d = await depositsRepo.get(tx, id);
    if (!d || d.kind !== 'extra') throw new ServiceError('NOT_FOUND', 'Deposit not found');
    await depositsRepo.remove(tx, id, timestamp(ctx));
  });
}

/** Pause from today: no deposit falls due until it is resumed. */
export async function pauseTarget(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await openTargetOrThrow(tx, id);
    const pauses = await pausesRepo.listForTarget(tx, id);
    if (pauses.some((p) => p.resumedOn === null)) return;
    const now = timestamp(ctx);
    await pausesRepo.insert(tx, { id: ctx.newId(), targetId: id, pausedOn: today(ctx), resumedOn: null, createdAt: now, updatedAt: now });
  });
}

/** Resume today: every deposit not yet recorded moves later by the length of the pause. */
export async function resumeTarget(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await targetOrThrow(tx, id);
    const open = (await pausesRepo.listForTarget(tx, id)).find((p) => p.resumedOn === null);
    if (!open) return;
    await pausesRepo.update(tx, { ...open, resumedOn: today(ctx), updatedAt: timestamp(ctx) });
  });
}

export async function setTargetArchived(ctx: ServiceContext, id: string, archived: boolean): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const t = await targetOrThrow(tx, id);
    await targetsRepo.update(tx, { ...t, archivedOn: archived ? today(ctx) : null, updatedAt: timestamp(ctx) });
  });
}

/** Delete a target with its deposits, pauses and payout records. Payments made to a debt stay on that debt. */
export async function deleteTarget(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await targetOrThrow(tx, id);
    await targetsRepo.remove(tx, id, timestamp(ctx));
  });
}

export async function listTargets(ctx: ServiceContext): Promise<TargetsState> {
  const [targets, deposits, pauses, payouts] = await Promise.all([
    targetsRepo.list(ctx.db),
    depositsRepo.listAll(ctx.db),
    pausesRepo.listAll(ctx.db),
    payoutsRepo.listAll(ctx.db),
  ]);
  return { targets, deposits, pauses, payouts, ...summarizeTargets(targets, deposits, pauses, payouts, today(ctx)) };
}
