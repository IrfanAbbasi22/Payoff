import { moneyRepo, peopleRepo, placesRepo } from '@/lib/db/queries/savings';
import type { SqlDb } from '@/lib/db/sql';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import type { ISODate, Paise } from '@/types/domain';
import type { MoneyEntry, SavingsState } from '@/types/savings';
import { formatINR } from '@/utils/format';
import { moveSchema, nameSchema, plainEntrySchema, type MoveInput, type PlainEntryInput, type Side } from '../schemas/savingsSchemas';
import { balanceOf, summarizeSavings } from '../utils/savings';

type Repo = typeof peopleRepo;

function parse<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw validationError(r.error.issues);
  return r.data;
}

// --- people and places ----------------------------------------------------

async function createNamed(ctx: ServiceContext, repo: Repo, raw: string): Promise<string> {
  const name = parse(nameSchema, raw);
  if (await repo.findByName(ctx.db, name)) throw new ServiceError('VALIDATION', `${name} is already added`, { name: 'Already added' });
  const id = ctx.newId();
  const now = timestamp(ctx);
  await repo.insert(ctx.db, { id, name, createdAt: now, updatedAt: now });
  return id;
}

async function renameNamed(ctx: ServiceContext, repo: Repo, id: string, raw: string, what: string): Promise<void> {
  const name = parse(nameSchema, raw);
  if (!(await repo.get(ctx.db, id))) throw new ServiceError('NOT_FOUND', `${what} not found`);
  if (await repo.findByName(ctx.db, name, id)) throw new ServiceError('VALIDATION', `${name} is already added`, { name: 'Already added' });
  await repo.rename(ctx.db, id, name, timestamp(ctx));
}

export const createPerson = (ctx: ServiceContext, name: string) => createNamed(ctx, peopleRepo, name);
export const createPlace = (ctx: ServiceContext, name: string) => createNamed(ctx, placesRepo, name);
export const renamePerson = (ctx: ServiceContext, id: string, name: string) => renameNamed(ctx, peopleRepo, id, name, 'Person');
export const renamePlace = (ctx: ServiceContext, id: string, name: string) => renameNamed(ctx, placesRepo, id, name, 'Place');

/**
 * Delete a person and every entry of their money. A move with someone else
 * goes entirely, so no half-move is left behind. The UI confirms first.
 */
export async function deletePerson(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (!(await peopleRepo.get(tx, id))) throw new ServiceError('NOT_FOUND', 'Person not found');
    const now = timestamp(ctx);
    for (const e of await moneyRepo.listForPerson(tx, id)) {
      if (!e.moveId) continue;
      for (const half of await moneyRepo.listMove(tx, e.moveId)) if (half.personId !== id) await moneyRepo.remove(tx, half.id, now);
    }
    await peopleRepo.remove(tx, id, now);
  });
}

/** A place can only go once nothing is recorded in it. */
export async function deletePlace(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    if (!(await placesRepo.get(tx, id))) throw new ServiceError('NOT_FOUND', 'Place not found');
    if ((await moneyRepo.countForPlace(tx, id)) > 0) {
      throw new ServiceError('PLACE_IN_USE', 'Money is still recorded in this place. Move or take it out first, or delete those entries.');
    }
    await placesRepo.remove(tx, id, timestamp(ctx));
  });
}

// --- entries ----------------------------------------------------------------

async function checkSide(db: SqlDb, s: Side) {
  const person = await peopleRepo.get(db, s.personId);
  if (!person) throw new ServiceError('NOT_FOUND', 'Person not found', { personId: 'Not found' });
  const place = await placesRepo.get(db, s.placeId);
  if (!place) throw new ServiceError('NOT_FOUND', 'Place not found', { placeId: 'Not found' });
  return { person, place };
}

function checkDate(ctx: ServiceContext, entryDate: string) {
  if (entryDate > today(ctx)) throw new ServiceError('FUTURE_DATE', 'The date cannot be in the future', { entryDate: 'Cannot be in the future' });
}

/** Refuse to take out more of a person's money than a place holds (entries being edited don't count). */
async function checkEnough(db: SqlDb, s: Side, amount: number, exclude: ReadonlySet<string>) {
  const { person, place } = await checkSide(db, s);
  const available = balanceOf(await moneyRepo.listAll(db), s.personId, s.placeId, exclude);
  if (amount > available) {
    throw new ServiceError(
      'NOT_ENOUGH',
      available > 0 ? `Only ${formatINR(available)} of ${person.name}'s money is in the ${place.name}` : `${person.name} has no money in the ${place.name}`,
      { amount: `Up to ${formatINR(Math.max(0, available))}` },
    );
  }
}

function newEntry(ctx: ServiceContext, s: Side, kind: MoneyEntry['kind'], v: { entryDate: string; amount: number; note: string | null }, moveId: string | null): MoneyEntry {
  const now = timestamp(ctx);
  return {
    id: ctx.newId(),
    personId: s.personId,
    placeId: s.placeId,
    kind,
    entryDate: v.entryDate as ISODate,
    amount: v.amount as Paise,
    note: v.note,
    moveId,
    createdAt: now,
    updatedAt: now,
  };
}

export async function addMoney(ctx: ServiceContext, input: PlainEntryInput): Promise<string> {
  const v = parse(plainEntrySchema, input);
  checkDate(ctx, v.entryDate);
  await checkSide(ctx.db, v);
  const e = newEntry(ctx, v, 'in', v, null);
  await moneyRepo.insert(ctx.db, e);
  return e.id;
}

export async function takeOut(ctx: ServiceContext, input: PlainEntryInput): Promise<string> {
  const v = parse(plainEntrySchema, input);
  checkDate(ctx, v.entryDate);
  return ctx.db.transaction(async (tx) => {
    await checkEnough(tx, v, v.amount, new Set());
    const e = newEntry(ctx, v, 'out', v, null);
    await moneyRepo.insert(tx, e);
    return e.id;
  });
}

/** Move money between places and/or people. Returns the move's id, shared by its two entries. */
export async function move(ctx: ServiceContext, input: MoveInput): Promise<string> {
  const v = parse(moveSchema, input);
  checkDate(ctx, v.entryDate);
  return ctx.db.transaction(async (tx) => {
    await checkEnough(tx, v.from, v.amount, new Set());
    await checkSide(tx, v.to);
    const moveId = ctx.newId();
    await moneyRepo.insert(tx, newEntry(ctx, v.from, 'out', v, moveId));
    await moneyRepo.insert(tx, newEntry(ctx, v.to, 'in', v, moveId));
    return moveId;
  });
}

/**
 * Change an entry. A move is changed as a whole (pass from and to), whichever
 * half's id is given; a plain entry keeps its kind.
 */
export async function updateEntry(ctx: ServiceContext, id: string, input: PlainEntryInput | MoveInput): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const before = await moneyRepo.get(tx, id);
    if (!before) throw new ServiceError('NOT_FOUND', 'Entry not found');
    const now = timestamp(ctx);
    if (before.moveId) {
      const v = parse(moveSchema, input);
      checkDate(ctx, v.entryDate);
      const halves = await moneyRepo.listMove(tx, before.moveId);
      await checkEnough(tx, v.from, v.amount, new Set(halves.map((h) => h.id)));
      await checkSide(tx, v.to);
      for (const h of halves) {
        const s = h.kind === 'out' ? v.from : v.to;
        await moneyRepo.update(tx, { ...h, ...s, entryDate: v.entryDate as ISODate, amount: v.amount as Paise, note: v.note, updatedAt: now });
      }
      return;
    }
    const v = parse(plainEntrySchema, input);
    checkDate(ctx, v.entryDate);
    if (before.kind === 'out') await checkEnough(tx, v, v.amount, new Set([before.id]));
    else await checkSide(tx, v);
    await moneyRepo.update(tx, { ...before, personId: v.personId, placeId: v.placeId, entryDate: v.entryDate as ISODate, amount: v.amount as Paise, note: v.note, updatedAt: now });
  });
}

/** Delete an entry; for a move, both halves. */
export async function deleteEntry(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const e = await moneyRepo.get(tx, id);
    if (!e) throw new ServiceError('NOT_FOUND', 'Entry not found');
    const now = timestamp(ctx);
    const all = e.moveId ? await moneyRepo.listMove(tx, e.moveId) : [e];
    for (const x of all) await moneyRepo.remove(tx, x.id, now);
  });
}

/** An existing person or place, or a new one to create with this name. */
export type Ref = { id: string } | { newName: string };

export interface MoneyFormInput {
  kind: 'in' | 'out' | 'move';
  person: Ref;
  place: Ref;
  /** For a move: where the money goes. */
  toPerson?: Ref;
  toPlace?: Ref;
  entryDate: string;
  amount: number;
  note: string | null;
}

/**
 * Save the entry form in one go: create any new person or place it names,
 * then add, take out or move (or change `editingId`). If the entry fails,
 * the new names are not kept either. Returns the entry's id (the move's id for a move).
 */
export async function saveMoney(ctx: ServiceContext, input: MoneyFormInput, editingId?: string): Promise<string> {
  return ctx.db.transaction(async (tx) => {
    // Everything below must use the transaction's handle: the browser's database
    // queues top-level calls, so using ctx.db here would wait on this transaction forever.
    ctx = { ...ctx, db: tx };
    const resolve = async (ref: Ref | undefined, create: (ctx: ServiceContext, name: string) => Promise<string>, what: string) => {
      if (!ref) throw new ServiceError('VALIDATION', `Choose ${what}`);
      return 'id' in ref ? ref.id : create(ctx, ref.newName);
    };
    const from = { personId: await resolve(input.person, createPerson, 'whose money it is'), placeId: await resolve(input.place, createPlace, 'a place') };
    const fields = { entryDate: input.entryDate, amount: input.amount, note: input.note };
    if (input.kind === 'move') {
      const to = { personId: await resolve(input.toPerson, createPerson, 'who it goes to'), placeId: await resolve(input.toPlace, createPlace, 'where it goes') };
      if (editingId) {
        await updateEntry(ctx, editingId, { from, to, ...fields });
        return editingId;
      }
      return move(ctx, { from, to, ...fields });
    }
    if (editingId) {
      await updateEntry(ctx, editingId, { ...from, ...fields });
      return editingId;
    }
    return input.kind === 'in' ? addMoney(ctx, { ...from, ...fields }) : takeOut(ctx, { ...from, ...fields });
  });
}

export async function listSavings(ctx: ServiceContext): Promise<SavingsState> {
  const [people, places, entries] = await Promise.all([peopleRepo.list(ctx.db), placesRepo.list(ctx.db), moneyRepo.listAll(ctx.db)]);
  return { people, places, entries, summary: summarizeSavings(people, places, entries) };
}
