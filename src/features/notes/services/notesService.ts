import { notesRepo } from '@/lib/db/queries/notes';
import type { SqlDb } from '@/lib/db/sql';
import { ServiceError, timestamp, validationError, type ServiceContext } from '@/lib/serviceContext';
import type { NoteDraft, StickyNote } from '@/types/notes';
import { BLANK_MESSAGE, isBlankDraft, noteDraftSchema, notePatchSchema } from '../schemas/notesSchemas';

async function noteOrThrow(db: SqlDb, id: string): Promise<StickyNote> {
  const note = await notesRepo.get(db, id);
  if (!note) throw new ServiceError('NOT_FOUND', 'Note not found');
  return note;
}

export async function createNote(ctx: ServiceContext, input: NoteDraft): Promise<string> {
  const r = noteDraftSchema.safeParse(input);
  if (!r.success) throw validationError(r.error.issues);
  const id = ctx.newId();
  const now = timestamp(ctx);
  await ctx.db.transaction((tx) => notesRepo.insert(tx, { id, ...r.data, createdAt: now, updatedAt: now }));
  return id;
}

/** Change part of a note. Nothing is written, and the edit time stays, when nothing changes. */
export async function updateNote(ctx: ServiceContext, id: string, patch: Partial<NoteDraft>): Promise<void> {
  const r = notePatchSchema.safeParse(patch);
  if (!r.success) throw validationError(r.error.issues);
  await ctx.db.transaction(async (tx) => {
    const before = await noteOrThrow(tx, id);
    const after = { ...before, ...r.data };
    if (isBlankDraft(after)) throw validationError([{ path: ['body'], message: BLANK_MESSAGE }]);
    if (after.title === before.title && after.body === before.body && after.color === before.color && after.pinned === before.pinned) return;
    await notesRepo.update(tx, { ...after, updatedAt: timestamp(ctx) });
  });
}

export async function deleteNote(ctx: ServiceContext, id: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    await noteOrThrow(tx, id);
    await notesRepo.remove(tx, id, timestamp(ctx));
  });
}

export async function listNotes(ctx: ServiceContext): Promise<StickyNote[]> {
  return notesRepo.list(ctx.db);
}
