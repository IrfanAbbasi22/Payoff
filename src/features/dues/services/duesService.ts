import { dueChangesRepo, duePaymentsRepo, duesRepo } from '@/lib/db/queries/dues';
import type { SqlDb } from '@/lib/db/sql';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import type { ISODate, Paise } from '@/types/domain';
import type { Due, DuePayment, DuesState } from '@/types/dues';
import { formatINR } from '@/utils/format';
import { isoDate } from '@/utils/validation';
import { dueInputSchema, paymentInputSchema, type DueInput, type DuePaymentInput } from '../schemas/duesSchemas';
import { summarizeDue, summarizeDues } from '../utils/dues';

export type { DueInput } from '../schemas/duesSchemas';

function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw validationError(r.error.issues);
  return r.data;
}

async function dueOrThrow(db: SqlDb, id: string): Promise<Due> {
  const due = await duesRepo.get(db, id);
  if (!due) throw new ServiceError('NOT_FOUND', 'Not found');
  return due;
}

/** The stored fields for a validated input; the other kind's fields are cleared. */
function fields(v: ReturnType<typeof dueInputSchema.parse>) {
  const once = v.kind === 'one_time';
  return {
    direction: v.direction,
    kind: v.kind,
    personName: v.personName,
    title: v.title,
    startedOn: v.startedOn as ISODate,
    notes: v.notes,
    amount: once ? (v.amount as Paise) : null,
    dueOn: once ? (v.dueOn as ISODate) : null,
    sources: once && v.direction === 'to_me' ? (v.sources ?? []).map((s) => ({ name: s.name, amount: s.amount as Paise })) : [],
    emi: once ? null : (v.emi as Paise),
    firstDue: once ? null : (v.firstDue as ISODate),
    lastDue: once ? null : (v.lastDue as ISODate),
    priorReceived: once ? 0 : (v.priorReceived ?? 0),
  };
}

export async function createDue(ctx: ServiceContext, input: DueInput): Promise<string> {
  const v = parse(dueInputSchema, input);
  const id = ctx.newId();
  const now = timestamp(ctx);
  await duesRepo.insert(ctx.db, { id, ...fields(v), settledOn: null, settleNote: null, createdAt: now, updatedAt: now });
  return id;
}

/** Edit a due. A new settle-by date is kept in the date history, as with changeDueDate. */
export async function updateDue(ctx: ServiceContext, id: string, input: DueInput): Promise<void> {
  const v = parse(dueInputSchema, input);
  await ctx.db.transaction(async (tx) => {
    const before = await dueOrThrow(tx, id);
    const after: Due = { ...before, ...fields(v), updatedAt: timestamp(ctx) };
    if (before.kind === 'one_time' && after.kind === 'one_time' && before.dueOn && after.dueOn && before.dueOn !== after.dueOn) {
      await dueChangesRepo.insert(tx, { id: ctx.newId(), dueId: id, fromDate: before.dueOn, toDate: after.dueOn, reason: null, createdAt: after.updatedAt, updatedAt: after.updatedAt });
    }
    await duesRepo.update(tx, after);
  });
}

/** Move a one-go due's settle-by date, keeping the history. */
export async function changeDueDate(ctx: ServiceContext, id: string, newDate: string, reason: string | null): Promise<void> {
  const date = parse(isoDate, newDate);
  await ctx.db.transaction(async (tx) => {
    const due = await dueOrThrow(tx, id);
    if (due.kind !== 'one_time' || !due.dueOn) throw new ServiceError('VALIDATION', 'Only a one-go amount has a date to settle by');
    if (date === due.dueOn) throw new ServiceError('VALIDATION', 'That is already the date', { dueOn: 'Choose a different date' });
    const now = timestamp(ctx);
    const note = reason?.trim() ? reason.trim().slice(0, 200) : null;
    await dueChangesRepo.insert(tx, { id: ctx.newId(), dueId: id, fromDate: due.dueOn, toDate: date as ISODate, reason: note, createdAt: now, updatedAt: now });
    await duesRepo.update(tx, { ...due, dueOn: date as ISODate, updatedAt: now });
  });
}

/** Refuse a payment larger than what's left (the payment being edited doesn't count). */
async function checkPayment(ctx: ServiceContext, db: SqlDb, due: Due, v: { paidOn: string; amount: number }, editingId?: string) {
  if (v.paidOn > today(ctx)) throw new ServiceError('FUTURE_DATE', 'The date cannot be in the future', { paidOn: 'Cannot be in the future' });
  const others = (await duePaymentsRepo.listForDue(db, due.id)).filter((p) => p.id !== editingId);
  const s = summarizeDue({ ...due, settledOn: null }, others, [], today(ctx));
  const left = Math.max(0, s.total - s.paid);
  if (v.amount > left) {
    throw new ServiceError('OVERPAYMENT', left > 0 ? `Only ${formatINR(left)} is left` : 'Nothing is left to pay', { amount: `Up to ${formatINR(left)}` });
  }
}

export async function recordPayment(ctx: ServiceContext, input: DuePaymentInput & { dueId: string }): Promise<string> {
  const v = parse(paymentInputSchema, input);
  return ctx.db.transaction(async (tx) => {
    const due = await dueOrThrow(tx, input.dueId);
    if (due.settledOn) throw new ServiceError('DUE_SETTLED', 'This is marked settled. Reopen it to record money.');
    await checkPayment(ctx, tx, due, v);
    const now = timestamp(ctx);
    const payment: DuePayment = { id: ctx.newId(), dueId: due.id, paidOn: v.paidOn as ISODate, amount: v.amount as Paise, note: v.note, createdAt: now, updatedAt: now };
    await duePaymentsRepo.insert(tx, payment);
    return payment.id;
  });
}

export async function updatePayment(ctx: ServiceContext, id: string, input: DuePaymentInput): Promise<void> {
  const v = parse(paymentInputSchema, input);
  await ctx.db.transaction(async (tx) => {
    const before = await duePaymentsRepo.get(tx, id);
    if (!before) throw new ServiceError('NOT_FOUND', 'Payment not found');
    await checkPayment(ctx, tx, await dueOrThrow(tx, before.dueId), v, id);
    await duePaymentsRepo.update(tx, { ...before, paidOn: v.paidOn as ISODate, amount: v.amount as Paise, note: v.note, updatedAt: timestamp(ctx) });
  });
}

export async function deletePayment(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (!(await duePaymentsRepo.get(tx, id))) throw new ServiceError('NOT_FOUND', 'Payment not found');
    await duePaymentsRepo.remove(tx, id, timestamp(ctx));
  });
}

/** Close a due that won't be paid in full (forgiven or written off). Undo with reopenDue. */
export async function settleDue(ctx: ServiceContext, id: string, note: string | null): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const due = await dueOrThrow(tx, id);
    await duesRepo.update(tx, { ...due, settledOn: today(ctx), settleNote: note?.trim() ? note.trim().slice(0, 200) : null, updatedAt: timestamp(ctx) });
  });
}

export async function reopenDue(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const due = await dueOrThrow(tx, id);
    await duesRepo.update(tx, { ...due, settledOn: null, settleNote: null, updatedAt: timestamp(ctx) });
  });
}

/** Permanently delete a due with its payments and date history. The UI confirms first. */
export async function deleteDue(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await dueOrThrow(tx, id);
    await duesRepo.remove(tx, id, timestamp(ctx));
  });
}

export async function listDues(ctx: ServiceContext): Promise<DuesState> {
  const [dues, payments, changes] = await Promise.all([duesRepo.list(ctx.db), duePaymentsRepo.listAll(ctx.db), dueChangesRepo.listAll(ctx.db)]);
  return { dues, payments, changes, summary: summarizeDues(dues, payments, changes, today(ctx)) };
}
