import { cardsRepo } from '@/lib/db/queries/cards';
import type { SqlDb } from '@/lib/db/sql';
import { ServiceError, timestamp, today, validationError, type ServiceContext } from '@/lib/serviceContext';
import type { CardsState, CreditCard } from '@/types/cards';
import type { Paise } from '@/types/domain';
import { cardInputSchema, type CardInput } from '../schemas/cardsSchemas';
import { summarizeCards } from '../utils/cards';

export type { CardInput } from '../schemas/cardsSchemas';

function parse(input: CardInput) {
  const r = cardInputSchema.safeParse(input);
  if (!r.success) throw validationError(r.error.issues);
  return { ...r.data, limit: r.data.limit as Paise, outstanding: r.data.outstanding as Paise };
}

async function checkName(db: SqlDb, name: string, exceptId?: string) {
  if (await cardsRepo.findByName(db, name, exceptId)) {
    throw new ServiceError('VALIDATION', `You already have a card called ${name}`, { name: 'You already have a card with this name' });
  }
}

async function cardOrThrow(db: SqlDb, id: string): Promise<CreditCard> {
  const card = await cardsRepo.get(db, id);
  if (!card) throw new ServiceError('NOT_FOUND', 'Card not found');
  return card;
}

export async function createCard(ctx: ServiceContext, input: CardInput): Promise<string> {
  const v = parse(input);
  const id = ctx.newId();
  await ctx.db.transaction(async (tx) => {
    await checkName(tx, v.name);
    const now = timestamp(ctx);
    await cardsRepo.insert(tx, { id, ...v, outstandingOn: today(ctx), createdAt: now, updatedAt: now });
  });
  return id;
}

/** Edit a card. The "updated" date moves only when the outstanding amount changes. */
export async function updateCard(ctx: ServiceContext, id: string, input: CardInput): Promise<void> {
  const v = parse(input);
  await ctx.db.transaction(async (tx) => {
    const before = await cardOrThrow(tx, id);
    // Only a new name is checked: two devices can each add "HDFC" before syncing, and both cards must stay editable.
    if (v.name.toLowerCase() !== before.name.trim().toLowerCase()) await checkName(tx, v.name, id);
    const outstandingOn = v.outstanding === before.outstanding ? before.outstandingOn : today(ctx);
    await cardsRepo.update(tx, { ...before, ...v, outstandingOn, updatedAt: timestamp(ctx) });
  });
}

export async function deleteCard(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await cardOrThrow(tx, id);
    await cardsRepo.remove(tx, id, timestamp(ctx));
  });
}

export async function listCards(ctx: ServiceContext): Promise<CardsState> {
  const cards = await cardsRepo.list(ctx.db);
  return { cards, summary: summarizeCards(cards) };
}
