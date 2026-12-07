import { format } from 'date-fns';

import { businessesRepo, cyclesRepo, entriesRepo } from '@/lib/db/queries/cashbook';
import type { SqlDb } from '@/lib/db/sql';
import { addDays } from '@/lib/engine/dates';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import type { CashbookState, CashCycle, CashEntry } from '@/types/cashbook';
import type { ISODate, Paise } from '@/types/domain';
import { businessInputSchema, cycleInputSchema, entryFieldsSchema, type BusinessInput, type CycleInput, type EntryFields, type EntryInput } from '../schemas/cashbookSchemas';
import { orderCycles, summarizeCycles } from '../utils/cashbook';

function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw validationError(r.error.issues);
  return r.data;
}

async function cycleOrThrow(db: SqlDb, id: string): Promise<CashCycle> {
  const cycle = await cyclesRepo.get(db, id);
  if (!cycle) throw new ServiceError('NOT_FOUND', 'Cycle not found');
  return cycle;
}

/** The business's cycles in chain order, and where `cycleId` sits in it. */
async function chain(db: SqlDb, cycle: CashCycle) {
  const cycles = orderCycles(await cyclesRepo.listForBusiness(db, cycle.businessId));
  return { cycles, index: cycles.findIndex((c) => c.id === cycle.id) };
}

function checkEntry(ctx: ServiceContext, fields: EntryFields) {
  const v = parse(entryFieldsSchema, fields);
  if (v.entryDate > today(ctx)) throw new ServiceError('FUTURE_DATE', 'The date cannot be in the future', { entryDate: 'Cannot be in the future' });
  return v;
}

/** Create a business with its first, open cycle. */
export async function createBusiness(ctx: ServiceContext, input: BusinessInput): Promise<string> {
  const v = parse(businessInputSchema, input);
  const id = ctx.newId();
  const now = timestamp(ctx);
  await ctx.db.transaction(async (tx) => {
    await businessesRepo.insert(tx, { id, name: v.name, createdAt: now, updatedAt: now });
    await cyclesRepo.insert(tx, {
      id: ctx.newId(),
      businessId: id,
      openedOn: v.openedOn as ISODate,
      closedAt: null,
      openingOverride: v.openingBalance !== 0 ? (v.openingBalance as Paise) : null,
      createdAt: now,
      updatedAt: now,
    });
  });
  return id;
}

export async function renameBusiness(ctx: ServiceContext, id: string, name: string): Promise<void> {
  const v = parse(businessInputSchema.pick({ name: true }), { name });
  if (!(await businessesRepo.get(ctx.db, id))) throw new ServiceError('NOT_FOUND', 'Business not found');
  await businessesRepo.rename(ctx.db, id, v.name, timestamp(ctx));
}

/** Permanently delete a business with every cycle and entry. The UI confirms first. */
export async function deleteBusiness(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (!(await businessesRepo.get(tx, id))) throw new ServiceError('NOT_FOUND', 'Business not found');
    await businessesRepo.remove(tx, id, timestamp(ctx));
  });
}

/** Record takings or an expense. Closed cycles accept corrections too; later carried balances follow. */
export async function addEntry(ctx: ServiceContext, input: EntryInput): Promise<string> {
  const v = checkEntry(ctx, input);
  await cycleOrThrow(ctx.db, input.cycleId);
  const id = ctx.newId();
  const now = timestamp(ctx);
  await entriesRepo.insert(ctx.db, {
    id,
    cycleId: input.cycleId,
    kind: v.kind,
    entryDate: v.entryDate as ISODate,
    amount: v.amount as Paise,
    label: v.label,
    note: v.note,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function updateEntry(ctx: ServiceContext, id: string, input: EntryFields): Promise<void> {
  const v = checkEntry(ctx, input);
  const before = await entriesRepo.get(ctx.db, id);
  if (!before) throw new ServiceError('NOT_FOUND', 'Entry not found');
  const after: CashEntry = {
    ...before,
    kind: v.kind,
    entryDate: v.entryDate as ISODate,
    amount: v.amount as Paise,
    label: v.label,
    note: v.note,
    updatedAt: timestamp(ctx),
  };
  await entriesRepo.update(ctx.db, after);
}

export async function deleteEntry(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (!(await entriesRepo.get(tx, id))) throw new ServiceError('NOT_FOUND', 'Entry not found');
    await entriesRepo.remove(tx, id, timestamp(ctx));
  });
}

/**
 * The cash was counted: close the cycle at `countedAt` and open the next one
 * the following day, carrying the balance. Returns the new cycle's id, or null
 * when a newer cycle already exists (two devices counted at once and synced).
 */
export async function closeCycle(ctx: ServiceContext, cycleId: string, countedAt: string): Promise<string | null> {
  const at = new Date(countedAt);
  if (Number.isNaN(at.getTime())) throw new ServiceError('VALIDATION', 'Enter when the cash was counted', { countedAt: 'Enter a date and time' });
  return ctx.db.transaction(async (tx) => {
    const cycle = await cycleOrThrow(tx, cycleId);
    if (cycle.closedAt) throw new ServiceError('CYCLE_NOT_OPEN', 'This cycle is already counted');
    const { cycles, index } = await chain(tx, cycle);
    const now = timestamp(ctx);
    await cyclesRepo.update(tx, { ...cycle, closedAt: at.toISOString(), updatedAt: now });
    if (index < cycles.length - 1) return null;
    const id = ctx.newId();
    const countedOn = format(at, 'yyyy-MM-dd') as ISODate;
    const openedOn = addDays(countedOn, 1);
    await cyclesRepo.insert(tx, {
      id,
      businessId: cycle.businessId,
      // Never before the counted cycle's own start, so the chain keeps its order.
      openedOn: openedOn > cycle.openedOn ? openedOn : cycle.openedOn,
      closedAt: null,
      openingOverride: null,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  });
}

/** Undo "Count cash" on the latest counted cycle while the cycle after it is still empty. */
export async function reopenCycle(ctx: ServiceContext, cycleId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const cycle = await cycleOrThrow(tx, cycleId);
    const { cycles, index } = await chain(tx, cycle);
    const next = cycles[index + 1];
    if (!cycle.closedAt || !next || index !== cycles.length - 2 || next.closedAt) {
      throw new ServiceError('CYCLE_NOT_LATEST', 'Only the most recently counted cycle can be reopened');
    }
    if (next.openingOverride !== null || (await entriesRepo.countForCycle(tx, next.id)) > 0) {
      throw new ServiceError('CYCLE_NOT_EMPTY', 'Delete the entries in the newer cycle first');
    }
    const now = timestamp(ctx);
    await cyclesRepo.remove(tx, next.id, now);
    await cyclesRepo.update(tx, { ...cycle, closedAt: null, updatedAt: now });
  });
}

/** Set or clear a cycle's own opening balance (null: carry the previous balance), and its start date. */
export async function updateCycle(ctx: ServiceContext, cycleId: string, input: CycleInput): Promise<void> {
  const v = parse(cycleInputSchema, input);
  await ctx.db.transaction(async (tx) => {
    const cycle = await cycleOrThrow(tx, cycleId);
    const { cycles, index } = await chain(tx, cycle);
    const prev = cycles[index - 1];
    const next = cycles[index + 1];
    if ((prev && v.openedOn < prev.openedOn) || (next && v.openedOn > next.openedOn)) {
      throw new ServiceError('VALIDATION', 'The start date must fall between the cycles before and after', { openedOn: 'Between the cycles before and after' });
    }
    await cyclesRepo.update(tx, {
      ...cycle,
      openedOn: v.openedOn as ISODate,
      openingOverride: v.openingOverride as Paise | null,
      updatedAt: timestamp(ctx),
    });
  });
}

/** Every business with its cycles worked out, oldest business first. */
export async function listCashbooks(ctx: ServiceContext): Promise<CashbookState[]> {
  const [businesses, cycles, entries] = await Promise.all([
    businessesRepo.list(ctx.db),
    cyclesRepo.listAll(ctx.db),
    entriesRepo.listAll(ctx.db),
  ]);
  const states: CashbookState[] = [];
  for (const business of businesses) {
    const own = cycles.filter((c) => c.businessId === business.id);
    const ids = new Set(own.map((c) => c.id));
    const summaries = summarizeCycles(own, entries.filter((e) => ids.has(e.cycleId)));
    const current = summaries[summaries.length - 1];
    if (current) states.push({ business, cycles: summaries, current });
  }
  return states;
}
