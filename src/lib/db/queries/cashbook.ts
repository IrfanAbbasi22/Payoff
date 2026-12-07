import type { Business, CashCycle, CashEntry } from '@/types/cashbook';
import type { ISODate, Paise } from '@/types/domain';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface BusinessRow {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

interface CycleRow {
  id: string;
  business_id: string;
  opened_on: string;
  closed_at: string | null;
  opening_override_paise: number | null;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  id: string;
  cycle_id: string;
  kind: CashEntry['kind'];
  entry_date: string;
  amount_paise: number;
  label: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

const toBusiness = (r: BusinessRow): Business => ({ id: r.id, name: r.name, createdAt: r.created_at, updatedAt: r.updated_at });

const toCycle = (r: CycleRow): CashCycle => ({
  id: r.id,
  businessId: r.business_id,
  openedOn: r.opened_on as ISODate,
  closedAt: r.closed_at,
  openingOverride: r.opening_override_paise as Paise | null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toEntry = (r: EntryRow): CashEntry => ({
  id: r.id,
  cycleId: r.cycle_id,
  kind: r.kind,
  entryDate: r.entry_date as ISODate,
  amount: r.amount_paise as Paise,
  label: r.label,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const businessesRepo = {
  async list(db: SqlDb): Promise<Business[]> {
    return (await db.all<BusinessRow>('SELECT * FROM businesses ORDER BY created_at ASC, id ASC')).map(toBusiness);
  },
  async get(db: SqlDb, id: string): Promise<Business | null> {
    const row = await db.first<BusinessRow>('SELECT * FROM businesses WHERE id = ?', [id]);
    return row ? toBusiness(row) : null;
  },
  async insert(db: SqlDb, b: Business): Promise<void> {
    await db.run('INSERT INTO businesses (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', [b.id, b.name, b.createdAt, b.updatedAt]);
  },
  async rename(db: SqlDb, id: string, name: string, timestamp: string): Promise<void> {
    await db.run('UPDATE businesses SET name = ?, updated_at = ? WHERE id = ?', [name, timestamp, id]);
  },
  /** Deletes the business and (by cascade) its cycles and entries. */
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM businesses WHERE id = ?', [id]);
    await recordTombstone(db, 'businesses', id, timestamp);
  },
};

export const cyclesRepo = {
  async listAll(db: SqlDb): Promise<CashCycle[]> {
    return (await db.all<CycleRow>('SELECT * FROM cash_cycles')).map(toCycle);
  },
  async listForBusiness(db: SqlDb, businessId: string): Promise<CashCycle[]> {
    return (await db.all<CycleRow>('SELECT * FROM cash_cycles WHERE business_id = ?', [businessId])).map(toCycle);
  },
  async get(db: SqlDb, id: string): Promise<CashCycle | null> {
    const row = await db.first<CycleRow>('SELECT * FROM cash_cycles WHERE id = ?', [id]);
    return row ? toCycle(row) : null;
  },
  async insert(db: SqlDb, c: CashCycle): Promise<void> {
    await db.run(
      `INSERT INTO cash_cycles (id, business_id, opened_on, closed_at, opening_override_paise, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [c.id, c.businessId, c.openedOn, c.closedAt, c.openingOverride, c.createdAt, c.updatedAt],
    );
  },
  async update(db: SqlDb, c: CashCycle): Promise<void> {
    await db.run('UPDATE cash_cycles SET opened_on = ?, closed_at = ?, opening_override_paise = ?, updated_at = ? WHERE id = ?', [
      c.openedOn,
      c.closedAt,
      c.openingOverride,
      c.updatedAt,
      c.id,
    ]);
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM cash_cycles WHERE id = ?', [id]);
    await recordTombstone(db, 'cash_cycles', id, timestamp);
  },
};

export const entriesRepo = {
  async listAll(db: SqlDb): Promise<CashEntry[]> {
    return (await db.all<EntryRow>('SELECT * FROM cash_entries')).map(toEntry);
  },
  async countForCycle(db: SqlDb, cycleId: string): Promise<number> {
    return (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM cash_entries WHERE cycle_id = ?', [cycleId]))?.n ?? 0;
  },
  async get(db: SqlDb, id: string): Promise<CashEntry | null> {
    const row = await db.first<EntryRow>('SELECT * FROM cash_entries WHERE id = ?', [id]);
    return row ? toEntry(row) : null;
  },
  async insert(db: SqlDb, e: CashEntry): Promise<void> {
    await db.run(
      `INSERT INTO cash_entries (id, cycle_id, kind, entry_date, amount_paise, label, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.id, e.cycleId, e.kind, e.entryDate, e.amount, e.label, e.note, e.createdAt, e.updatedAt],
    );
  },
  async update(db: SqlDb, e: CashEntry): Promise<void> {
    await db.run('UPDATE cash_entries SET kind = ?, entry_date = ?, amount_paise = ?, label = ?, note = ?, updated_at = ? WHERE id = ?', [
      e.kind,
      e.entryDate,
      e.amount,
      e.label,
      e.note,
      e.updatedAt,
      e.id,
    ]);
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM cash_entries WHERE id = ?', [id]);
    await recordTombstone(db, 'cash_entries', id, timestamp);
  },
};
