import type { MoneyEntry, Person, Place } from '@/types/savings';
import type { ISODate, Paise } from '@/types/domain';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface NamedRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  id: string;
  person_id: string;
  place_id: string;
  kind: MoneyEntry['kind'];
  entry_date: string;
  amount_paise: number;
  note: string | null;
  move_id: string | null;
  created_at: string;
  updated_at: string;
}

const toNamed = (r: NamedRow): Person & Place => ({ id: r.id, name: r.name, createdAt: r.created_at, updatedAt: r.updated_at });

const toEntry = (r: EntryRow): MoneyEntry => ({
  id: r.id,
  personId: r.person_id,
  placeId: r.place_id,
  kind: r.kind,
  entryDate: r.entry_date as ISODate,
  amount: r.amount_paise as Paise,
  note: r.note,
  moveId: r.move_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** People and places have the same shape; one repository per table. */
function namedRepo(table: 'people' | 'places') {
  return {
    async list(db: SqlDb): Promise<(Person & Place)[]> {
      return (await db.all<NamedRow>(`SELECT * FROM ${table} ORDER BY created_at ASC, id ASC`)).map(toNamed);
    },
    async get(db: SqlDb, id: string): Promise<(Person & Place) | null> {
      const row = await db.first<NamedRow>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
      return row ? toNamed(row) : null;
    },
    /** Another row with this name, ignoring case and surrounding spaces. */
    async findByName(db: SqlDb, name: string, exceptId?: string): Promise<(Person & Place) | null> {
      const row = await db.first<NamedRow>(`SELECT * FROM ${table} WHERE lower(trim(name)) = lower(trim(?)) AND id != ?`, [name, exceptId ?? '']);
      return row ? toNamed(row) : null;
    },
    async insert(db: SqlDb, r: Person | Place): Promise<void> {
      await db.run(`INSERT INTO ${table} (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)`, [r.id, r.name, r.createdAt, r.updatedAt]);
    },
    async rename(db: SqlDb, id: string, name: string, timestamp: string): Promise<void> {
      await db.run(`UPDATE ${table} SET name = ?, updated_at = ? WHERE id = ?`, [name, timestamp, id]);
    },
    async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
      await db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
      await recordTombstone(db, table, id, timestamp);
    },
  };
}

export const peopleRepo = namedRepo('people');
export const placesRepo = namedRepo('places');

export const moneyRepo = {
  async listAll(db: SqlDb): Promise<MoneyEntry[]> {
    return (await db.all<EntryRow>('SELECT * FROM money_entries')).map(toEntry);
  },
  async get(db: SqlDb, id: string): Promise<MoneyEntry | null> {
    const row = await db.first<EntryRow>('SELECT * FROM money_entries WHERE id = ?', [id]);
    return row ? toEntry(row) : null;
  },
  async listMove(db: SqlDb, moveId: string): Promise<MoneyEntry[]> {
    return (await db.all<EntryRow>('SELECT * FROM money_entries WHERE move_id = ?', [moveId])).map(toEntry);
  },
  async listForPerson(db: SqlDb, personId: string): Promise<MoneyEntry[]> {
    return (await db.all<EntryRow>('SELECT * FROM money_entries WHERE person_id = ?', [personId])).map(toEntry);
  },
  async countForPlace(db: SqlDb, placeId: string): Promise<number> {
    return (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM money_entries WHERE place_id = ?', [placeId]))?.n ?? 0;
  },
  async insert(db: SqlDb, e: MoneyEntry): Promise<void> {
    await db.run(
      `INSERT INTO money_entries (id, person_id, place_id, kind, entry_date, amount_paise, note, move_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.id, e.personId, e.placeId, e.kind, e.entryDate, e.amount, e.note, e.moveId, e.createdAt, e.updatedAt],
    );
  },
  async update(db: SqlDb, e: MoneyEntry): Promise<void> {
    await db.run('UPDATE money_entries SET person_id = ?, place_id = ?, entry_date = ?, amount_paise = ?, note = ?, updated_at = ? WHERE id = ?', [
      e.personId,
      e.placeId,
      e.entryDate,
      e.amount,
      e.note,
      e.updatedAt,
      e.id,
    ]);
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM money_entries WHERE id = ?', [id]);
    await recordTombstone(db, 'money_entries', id, timestamp);
  },
};
