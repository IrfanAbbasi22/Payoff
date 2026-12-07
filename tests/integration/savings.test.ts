import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import {
  addMoney,
  createPerson,
  createPlace,
  deleteEntry,
  deletePerson,
  deletePlace,
  listSavings,
  move,
  renamePerson,
  renamePlace,
  saveMoney,
  takeOut,
  updateEntry,
} from '@/features/savings/services/savingsService';
import { ServiceError, type ServiceContext } from '@/lib/serviceContext';
import { createBackup, parseBackup, restoreBackup } from '@/features/settings/services/backupService';
import { applySyncData, readLocalSyncData } from '@/features/sync/services/syncService';
import { emptySyncData, mergeSyncData } from '@/features/sync/utils/merge';

const opened: (SqlDb & { close(): void })[] = [];
let n = 0;
let clock = new Date(2026, 11, 7, 15, 0); // 7 Dec 2026, local

async function open(name = 'dev'): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `${name}-${String(++n).padStart(4, '0')}` };
}
beforeEach(() => {
  clock = new Date(2026, 11, 7, 15, 0);
});
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof ServiceError ? { code: e.code, message: e.message } : { code: `not a ServiceError: ${String(e)}`, message: '' };
  }
  return { code: 'resolved', message: '' };
};
const money = (personId: string, placeId: string, rupees: number, entryDate = '2026-12-01') => ({ personId, placeId, entryDate, amount: rupees * 100, note: null });

async function setup(ctx: ServiceContext) {
  const dady = await createPerson(ctx, 'Dady');
  const irfan = await createPerson(ctx, 'Irfan');
  const locker = await createPlace(ctx, 'Locker');
  const wallet = await createPlace(ctx, 'Wallet');
  return { dady, irfan, locker, wallet };
}
const totalOf = async (ctx: ServiceContext, personId: string) => (await listSavings(ctx)).summary.byPerson.find((p) => p.person.id === personId)!.total;

describe('savings service', () => {
  test('people and places', async () => {
    const ctx = await open();
    const { dady, wallet } = await setup(ctx);
    expect((await failure(createPlace(ctx, ' wallet '))).code).toBe('VALIDATION');
    expect((await failure(createPerson(ctx, 'DADY'))).code).toBe('VALIDATION');
    await renamePlace(ctx, wallet, 'WALLET');
    await renamePerson(ctx, dady, 'Daddy');
    const s = await listSavings(ctx);
    expect(s.places.map((p) => p.name)).toEqual(['Locker', 'WALLET']);
    expect(s.people.map((p) => p.name)).toEqual(['Daddy', 'Irfan']);
    expect((await failure(renamePerson(ctx, dady, 'irfan'))).code).toBe('VALIDATION');
  });

  test('add and take out', async () => {
    const ctx = await open();
    const { dady, wallet } = await setup(ctx);
    await addMoney(ctx, money(dady, wallet, 15000));
    const short = await failure(takeOut(ctx, money(dady, wallet, 16000)));
    expect(short.code).toBe('NOT_ENOUGH');
    expect(short.message).toContain('₹15,000');
    await takeOut(ctx, money(dady, wallet, 5000));
    expect(await totalOf(ctx, dady)).toBe(1000000);
  });

  test('move', async () => {
    const ctx = await open();
    const { dady, irfan, locker, wallet } = await setup(ctx);
    expect((await failure(move(ctx, { from: { personId: dady, placeId: wallet }, to: { personId: dady, placeId: locker }, entryDate: '2026-12-02', amount: 100, note: null }))).code).toBe('NOT_ENOUGH');
    await addMoney(ctx, money(dady, wallet, 15000));
    expect((await failure(move(ctx, { from: { personId: dady, placeId: wallet }, to: { personId: dady, placeId: wallet }, entryDate: '2026-12-02', amount: 100, note: null }))).code).toBe('VALIDATION');

    const moveId = await move(ctx, { from: { personId: dady, placeId: wallet }, to: { personId: irfan, placeId: locker }, entryDate: '2026-12-02', amount: 1500000, note: 'For the mobile' });
    let s = await listSavings(ctx);
    const halves = s.entries.filter((e) => e.moveId === moveId);
    expect(halves.map((e) => [e.kind, e.personId, e.placeId, e.amount]).sort()).toEqual(
      [
        ['in', irfan, locker, 1500000],
        ['out', dady, wallet, 1500000],
      ].sort(),
    );

    // Re-saving the move unchanged passes, even though it used Dady's whole Wallet balance.
    const out = halves.find((e) => e.kind === 'out')!;
    await updateEntry(ctx, out.id, { from: { personId: dady, placeId: wallet }, to: { personId: irfan, placeId: locker }, entryDate: '2026-12-02', amount: 1500000, note: 'For the mobile' });
    await updateEntry(ctx, halves.find((e) => e.kind === 'in')!.id, {
      from: { personId: dady, placeId: wallet },
      to: { personId: irfan, placeId: locker },
      entryDate: '2026-12-03',
      amount: 1000000,
      note: null,
    });
    s = await listSavings(ctx);
    expect(s.entries.filter((e) => e.moveId === moveId).map((e) => [e.amount, e.entryDate, e.note])).toEqual([
      [1000000, '2026-12-03', null],
      [1000000, '2026-12-03', null],
    ]);
    expect(await totalOf(ctx, irfan)).toBe(1000000);

    await deleteEntry(ctx, out.id);
    s = await listSavings(ctx);
    expect(s.entries.filter((e) => e.moveId === moveId)).toEqual([]);
    expect(await ctx.db.all('SELECT row_id FROM sync_tombstones WHERE table_name = ?', ['money_entries'])).toHaveLength(2);
  });

  test('validation', async () => {
    const ctx = await open();
    const { dady, wallet } = await setup(ctx);
    expect((await failure(addMoney(ctx, money(dady, wallet, 0)))).code).toBe('VALIDATION');
    expect((await failure(addMoney(ctx, money(dady, wallet, 10, '2026-12-08')))).code).toBe('FUTURE_DATE');
    expect((await failure(addMoney(ctx, money('nobody', wallet, 10)))).code).toBe('NOT_FOUND');
    expect((await failure(addMoney(ctx, money(dady, 'nowhere', 10)))).code).toBe('NOT_FOUND');
  });

  test('editing a plain entry keeps its own amount out of the check', async () => {
    const ctx = await open();
    const { dady, wallet } = await setup(ctx);
    await addMoney(ctx, money(dady, wallet, 1000));
    const out = await takeOut(ctx, money(dady, wallet, 1000));
    await updateEntry(ctx, out, money(dady, wallet, 800, '2026-12-02'));
    expect((await failure(updateEntry(ctx, out, money(dady, wallet, 1200)))).code).toBe('NOT_ENOUGH');
    expect(await totalOf(ctx, dady)).toBe(20000);
  });

  test('sync keeps savings rows', async () => {
    const a = await open('a');
    const { dady, irfan, locker, wallet } = await setup(a);
    await addMoney(a, money(dady, wallet, 15000));
    await move(a, { from: { personId: dady, placeId: wallet }, to: { personId: irfan, placeId: locker }, entryDate: '2026-12-02', amount: 100000, note: null });
    const data = await readLocalSyncData(a.db);
    expect(data.tables.people).toHaveLength(2);
    expect(data.tables.places).toHaveLength(2);
    expect(data.tables.money_entries).toHaveLength(3);
    expect(mergeSyncData(data, emptySyncData()).tables.money_entries).toHaveLength(3);
    const b = await open('b');
    await applySyncData(b, data);
    expect(await listSavings(b)).toEqual(await listSavings(a));
  });

  test('merge drops orphans', async () => {
    const a = await open('a');
    const { dady, irfan, locker, wallet } = await setup(a);
    await addMoney(a, money(dady, wallet, 15000));
    await addMoney(a, money(irfan, wallet, 100));
    const b = await open('b');
    await applySyncData(b, await readLocalSyncData(a.db));
    clock = new Date(2026, 11, 7, 16, 0);
    await deletePerson(a, dady);
    const merged = mergeSyncData(await readLocalSyncData(a.db), await readLocalSyncData(b.db));
    expect(merged.tables.people.map((r) => r.id)).toEqual([irfan]);
    expect(merged.tables.money_entries.every((r) => r.person_id === irfan)).toBe(true);

    // A move half whose partner was deleted elsewhere goes too.
    const moveId = await move(a, { from: { personId: irfan, placeId: wallet }, to: { personId: irfan, placeId: locker }, entryDate: '2026-12-02', amount: 100, note: null });
    const withMove = await readLocalSyncData(a.db);
    const outHalf = withMove.tables.money_entries.find((r) => r.move_id === moveId && r.kind === 'out')!;
    const lopsided = { ...withMove, tombstones: [...withMove.tombstones, { table_name: 'money_entries', row_id: String(outHalf.id), deleted_at: '2026-12-07T23:00:00.000Z' }] };
    expect(mergeSyncData(lopsided, emptySyncData()).tables.money_entries.filter((r) => r.move_id === moveId)).toEqual([]);
  });

  test('backup round trip, and old backups', async () => {
    const a = await open('a');
    const { dady, wallet } = await setup(a);
    await addMoney(a, money(dady, wallet, 15000));
    const backup = await createBackup(a);
    expect(backup.tables.money_entries).toHaveLength(1);
    const b = await open('b');
    await restoreBackup(b, backup);
    expect(await listSavings(b)).toEqual(await listSavings(a));

    const old = { ...backup, schemaVersion: 4, tables: { ...backup.tables } as Partial<typeof backup.tables> };
    delete old.tables.people;
    delete old.tables.places;
    delete old.tables.money_entries;
    const c = await open('c');
    await restoreBackup(c, await parseBackup(c, JSON.stringify(old)));
    expect((await listSavings(c)).people).toEqual([]);
  });

  test('saveMoney creates new names together with the entry', async () => {
    const ctx = await open();
    const { dady, wallet } = await setup(ctx);
    await saveMoney(ctx, { kind: 'in', person: { newName: 'Ammi' }, place: { newName: 'Almirah' }, entryDate: '2026-12-01', amount: 300000, note: null });
    let s = await listSavings(ctx);
    expect(s.people.map((p) => p.name)).toEqual(['Dady', 'Irfan', 'Ammi']);
    expect(s.summary.byPlace.find((p) => p.place.name === 'Almirah')!.total).toBe(300000);

    // Nothing is created when the entry itself fails.
    const failed = await failure(saveMoney(ctx, { kind: 'out', person: { newName: 'Nobody' }, place: { id: wallet }, entryDate: '2026-12-01', amount: 100, note: null }));
    expect(failed.code).toBe('NOT_ENOUGH');
    s = await listSavings(ctx);
    expect(s.people.map((p) => p.name)).not.toContain('Nobody');

    await addMoney(ctx, money(dady, wallet, 1000));
    const moveId = await saveMoney(ctx, {
      kind: 'move',
      person: { id: dady },
      place: { id: wallet },
      toPerson: { id: dady },
      toPlace: { newName: 'Bank' },
      entryDate: '2026-12-02',
      amount: 50000,
      note: null,
    });
    s = await listSavings(ctx);
    const half = s.entries.find((e) => e.moveId === moveId && e.kind === 'in')!;
    await saveMoney(ctx, { kind: 'move', person: { id: dady }, place: { id: wallet }, toPerson: { id: dady }, toPlace: { id: half.placeId }, entryDate: '2026-12-02', amount: 60000, note: 'Deposit' }, half.id);
    s = await listSavings(ctx);
    expect(s.entries.filter((e) => e.moveId === moveId).map((e) => e.amount)).toEqual([60000, 60000]);
  });

  test('delete place and person', async () => {
    const ctx = await open();
    const { dady, irfan, locker, wallet } = await setup(ctx);
    await addMoney(ctx, money(dady, wallet, 15000));
    expect((await failure(deletePlace(ctx, wallet))).code).toBe('PLACE_IN_USE');
    await deletePlace(ctx, locker);
    expect((await listSavings(ctx)).places.map((p) => p.name)).toEqual(['Wallet']);

    await addMoney(ctx, money(irfan, wallet, 2000));
    await move(ctx, { from: { personId: dady, placeId: wallet }, to: { personId: irfan, placeId: wallet }, entryDate: '2026-12-02', amount: 500000, note: null });
    expect(await totalOf(ctx, irfan)).toBe(700000);
    await deletePerson(ctx, dady);
    const s = await listSavings(ctx);
    expect(s.people.map((p) => p.name)).toEqual(['Irfan']);
    expect(s.entries.every((e) => e.personId === irfan && e.moveId === null)).toBe(true);
    expect(await totalOf(ctx, irfan)).toBe(200000);
  });
});
