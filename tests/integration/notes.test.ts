import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import { createNote, deleteNote, listNotes, updateNote } from '@/features/notes/services/notesService';
import type { NoteColor, NoteDraft } from '@/types/notes';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import { createBackup, parseBackup, restoreBackup } from '@/features/settings/services/backupService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { mergeSyncData } from '@/features/sync/utils/merge';

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
let clock = new Date(2026, 11, 13, 10, 0); // 13 Dec 2026, local

async function open(name = 'dev'): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `${name}-${String(++n).padStart(4, '0')}` };
}
beforeEach(() => {
  clock = new Date(2026, 11, 13, 10, 0);
});
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

const failure = async (p: Promise<unknown>): Promise<{ code: string; message: string; fields: Record<string, string> }> => {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? { code: e.code, message: e.message, fields: e.fields } : { code: `not a ServiceError: ${String(e)}`, message: '', fields: {} };
  }
  return { code: 'resolved', message: '', fields: {} };
};

const note = (over: Partial<NoteDraft> = {}): NoteDraft => ({ body: 'HDFC bill on the **15th**', color: 'yellow', pinned: false, ...over });

describe('notes service', () => {
  test('create and list in order: pinned first, then newest edit', async () => {
    const ctx = await open();
    const a = await createNote(ctx, note({ body: 'A' }));
    clock = new Date(2026, 11, 13, 10, 5);
    const b = await createNote(ctx, note({ body: 'B', pinned: true, color: 'blue' }));
    clock = new Date(2026, 11, 13, 10, 10);
    const c = await createNote(ctx, note({ body: 'C' }));
    const notes = await listNotes(ctx);
    expect(notes.map((x) => x.id)).toEqual([b, c, a]);
    expect(notes[0]).toMatchObject({ body: 'B', color: 'blue', pinned: true });
    expect(notes[2]).toMatchObject({ body: 'A', color: 'yellow', pinned: false });
  });

  test('validation', async () => {
    const ctx = await open();
    for (const body of ['', '  \n ', '- ']) {
      const blank = await failure(createNote(ctx, note({ body })));
      expect(blank.code, JSON.stringify(body)).toBe('VALIDATION');
      expect(blank.fields.body).toBe('Write something first');
    }
    const long = await failure(createNote(ctx, note({ body: 'x'.repeat(20001) })));
    expect(long).toMatchObject({ code: 'VALIDATION', fields: { body: 'Keep it under 20,000 characters' } });
    await createNote(ctx, note({ body: 'x'.repeat(20000) }));
    const colour = await failure(createNote(ctx, note({ color: 'red' as NoteColor })));
    expect(colour).toMatchObject({ code: 'VALIDATION', fields: { color: 'Pick a colour' } });
    const id = (await listNotes(ctx))[0]!.id;
    expect((await failure(updateNote(ctx, id, { body: ' ' }))).fields.body).toBe('Write something first');
    expect(await listNotes(ctx)).toHaveLength(1);
  });

  test('update patches, and a no-op leaves updatedAt alone', async () => {
    const ctx = await open();
    const id = await createNote(ctx, note());
    clock = new Date(2026, 11, 13, 10, 30);
    await updateNote(ctx, id, { color: 'green' });
    let x = (await listNotes(ctx))[0]!;
    expect(x).toMatchObject({ body: note().body, color: 'green', pinned: false, updatedAt: clock.toISOString(), createdAt: new Date(2026, 11, 13, 10, 0).toISOString() });
    const edited = clock.toISOString();
    clock = new Date(2026, 11, 13, 11, 0);
    await updateNote(ctx, id, { color: 'green', body: note().body });
    x = (await listNotes(ctx))[0]!;
    expect(x.updatedAt).toBe(edited);
    await updateNote(ctx, id, { pinned: true });
    x = (await listNotes(ctx))[0]!;
    expect(x).toMatchObject({ pinned: true, updatedAt: clock.toISOString() });
  });

  test('delete leaves a tombstone, and missing notes are not found', async () => {
    const ctx = await open();
    const id = await createNote(ctx, note());
    await deleteNote(ctx, id);
    expect(await listNotes(ctx)).toEqual([]);
    expect(await ctx.db.first('SELECT row_id FROM sync_tombstones WHERE table_name = ?', ['sticky_notes'])).toEqual({ row_id: id });
    expect((await failure(updateNote(ctx, id, { pinned: true }))).code).toBe('NOT_FOUND');
    expect((await failure(updateNote(ctx, 'missing', { pinned: true }))).code).toBe('NOT_FOUND');
    expect((await failure(deleteNote(ctx, 'missing'))).code).toBe('NOT_FOUND');
  });

  test('sync round trip', async () => {
    const a = await open('a');
    const id = await createNote(a, note());
    await createNote(a, note({ body: '- ~~milk~~\n- eggs', color: 'pink', pinned: true }));
    const data = await readLocalSyncData(a.db);
    expect(data.tables.sticky_notes).toHaveLength(2);
    const b = await open('b');
    await applySyncData(b, data);
    expect(await listNotes(b)).toEqual(await listNotes(a));

    clock = new Date(2026, 11, 13, 11, 0);
    await deleteNote(a, id);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.sticky_notes).toHaveLength(1);
  });

  test('backup round trip, and old backups', async () => {
    const a = await open('a');
    await createNote(a, note());
    await createNote(a, note({ body: 'Ask Dad about the ₹770', color: 'grey', pinned: true }));
    const backup = await createBackup(a);
    expect(backup.tables.sticky_notes).toHaveLength(2);
    const b = await open('b');
    await restoreBackup(b, backup);
    expect(await listNotes(b)).toEqual(await listNotes(a));

    const old = { ...backup, schemaVersion: 7, tables: { ...backup.tables } as Partial<typeof backup.tables> };
    delete old.tables.sticky_notes;
    const c = await open('c');
    await restoreBackup(c, await parseBackup(c, JSON.stringify(old)));
    expect(await listNotes(c)).toEqual([]);
  });
});
