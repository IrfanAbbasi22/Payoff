import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import { createCard, deleteCard, listCards, updateCard, type CardInput } from '@/features/cards/services/cardsService';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import { createBackup, parseBackup, restoreBackup } from '@/features/settings/services/backupService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { mergeSyncData } from '@/features/sync/utils/merge';

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
let clock = new Date(2026, 11, 8, 15, 0); // 8 Dec 2026, local

async function open(name = 'dev'): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `${name}-${String(++n).padStart(4, '0')}` };
}
beforeEach(() => {
  clock = new Date(2026, 11, 8, 15, 0);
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

const hdfc = (over: Partial<CardInput> = {}): CardInput => ({ name: 'HDFC', limit: 10000000, outstanding: 2500000, notes: null, ...over });
const icici = (over: Partial<CardInput> = {}): CardInput => ({ name: 'ICICI', limit: 5000000, outstanding: 5200000, notes: null, ...over });

describe('cards service', () => {
  test('create and list', async () => {
    const ctx = await open();
    await createCard(ctx, hdfc());
    await createCard(ctx, icici());
    const s = await listCards(ctx);
    expect(s.cards.map((c) => [c.name, c.outstandingOn])).toEqual([
      ['HDFC', '2026-12-08'],
      ['ICICI', '2026-12-08'],
    ]);
    expect(s.summary.available).toBe(7500000);
  });

  test('validation', async () => {
    const ctx = await open();
    await createCard(ctx, hdfc());
    expect((await failure(createCard(ctx, icici({ limit: 0 })))).code).toBe('VALIDATION');
    const noLimit = await failure(createCard(ctx, icici({ limit: null })));
    expect(noLimit.code).toBe('VALIDATION');
    expect(noLimit.fields.limit).toBe('Enter the total limit');
    expect((await failure(createCard(ctx, icici({ outstanding: -100 })))).code).toBe('VALIDATION');
    expect((await failure(createCard(ctx, icici({ name: '  ' })))).code).toBe('VALIDATION');
    const duplicate = await failure(createCard(ctx, icici({ name: ' hdfc ' })));
    expect(duplicate).toMatchObject({ code: 'VALIDATION', message: 'You already have a card called hdfc' });
    expect((await listCards(ctx)).cards).toHaveLength(1);
  });

  test('update keeps the date', async () => {
    const ctx = await open();
    const id = await createCard(ctx, hdfc());
    clock = new Date(2026, 11, 10, 9, 0);
    await updateCard(ctx, id, hdfc({ name: 'HDFC Millennia', limit: 12000000 }));
    let c = (await listCards(ctx)).cards[0]!;
    expect(c).toMatchObject({ name: 'HDFC Millennia', limit: 12000000, outstandingOn: '2026-12-08' });
    await updateCard(ctx, id, hdfc({ name: 'hdfc millennia', limit: 12000000 }));
    c = (await listCards(ctx)).cards[0]!;
    expect(c).toMatchObject({ name: 'hdfc millennia', outstandingOn: '2026-12-08' });
  });

  test('a name clash from sync still lets each card be updated', async () => {
    const a = await open('a');
    const mine = await createCard(a, hdfc());
    const b = await open('b');
    await createCard(b, hdfc({ outstanding: 100000 }));
    await applySyncData(a, mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db)));
    expect((await listCards(a)).cards.map((c) => c.name)).toEqual(['HDFC', 'HDFC']);
    clock = new Date(2026, 11, 10, 9, 0);
    await updateCard(a, mine, hdfc({ outstanding: 3000000 }));
    expect((await listCards(a)).cards.find((c) => c.id === mine)).toMatchObject({ outstanding: 3000000, outstandingOn: '2026-12-10' });
  });

  test('renaming to another card name fails, in any case', async () => {
    const ctx = await open();
    await createCard(ctx, hdfc());
    const other = await createCard(ctx, icici());
    expect(await failure(updateCard(ctx, other, icici({ name: 'hdfc' })))).toMatchObject({ code: 'VALIDATION', message: 'You already have a card called hdfc' });
  });

  test('outstanding to zero', async () => {
    const ctx = await open();
    const id = await createCard(ctx, hdfc());
    clock = new Date(2026, 11, 10, 9, 0);
    await updateCard(ctx, id, hdfc({ outstanding: 0 }));
    const s = await listCards(ctx);
    expect(s.cards[0]).toMatchObject({ outstanding: 0, outstandingOn: '2026-12-10' });
    expect(s.summary.items[0]).toMatchObject({ available: 10000000, used: 0 });
  });

  test('delete', async () => {
    const ctx = await open();
    const id = await createCard(ctx, hdfc());
    await deleteCard(ctx, id);
    expect((await listCards(ctx)).cards).toEqual([]);
    expect(await ctx.db.first('SELECT row_id FROM sync_tombstones WHERE table_name = ?', ['credit_cards'])).toEqual({ row_id: id });
    expect((await failure(updateCard(ctx, 'missing', hdfc()))).code).toBe('NOT_FOUND');
    expect((await failure(deleteCard(ctx, 'missing'))).code).toBe('NOT_FOUND');
  });

  test('sync round trip', async () => {
    const a = await open('a');
    const id = await createCard(a, hdfc());
    await createCard(a, icici());
    const data = await readLocalSyncData(a.db);
    expect(data.tables.credit_cards).toHaveLength(2);
    const b = await open('b');
    await applySyncData(b, data);
    expect(await listCards(b)).toEqual(await listCards(a));

    clock = new Date(2026, 11, 8, 16, 0);
    await deleteCard(a, id);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.credit_cards).toHaveLength(1);
  });

  test('backup round trip, and old backups', async () => {
    const a = await open('a');
    await createCard(a, hdfc());
    await createCard(a, icici({ notes: 'Travel card' }));
    const backup = await createBackup(a);
    expect(backup.tables.credit_cards).toHaveLength(2);
    const b = await open('b');
    await restoreBackup(b, backup);
    expect(await listCards(b)).toEqual(await listCards(a));

    const old = { ...backup, schemaVersion: 6, tables: { ...backup.tables } as Partial<typeof backup.tables> };
    delete old.tables.credit_cards;
    const c = await open('c');
    await restoreBackup(c, await parseBackup(c, JSON.stringify(old)));
    expect((await listCards(c)).cards).toEqual([]);
  });
});
