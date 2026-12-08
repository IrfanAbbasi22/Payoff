import type { CreditCard } from '@/types/cards';
import type { ISODate, Paise } from '@/types/domain';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface CardRow {
  id: string;
  name: string;
  limit_paise: number;
  outstanding_paise: number;
  outstanding_on: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const toCard = (r: CardRow): CreditCard => ({
  id: r.id,
  name: r.name,
  limit: r.limit_paise as Paise,
  outstanding: r.outstanding_paise as Paise,
  outstandingOn: r.outstanding_on as ISODate,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const cardsRepo = {
  /** In the order the cards were added. */
  async list(db: SqlDb): Promise<CreditCard[]> {
    return (await db.all<CardRow>('SELECT * FROM credit_cards ORDER BY created_at ASC, id ASC')).map(toCard);
  },
  async get(db: SqlDb, id: string): Promise<CreditCard | null> {
    const row = await db.first<CardRow>('SELECT * FROM credit_cards WHERE id = ?', [id]);
    return row ? toCard(row) : null;
  },
  /** Another card with this name, ignoring case and surrounding spaces. */
  async findByName(db: SqlDb, name: string, exceptId?: string): Promise<CreditCard | null> {
    const row = await db.first<CardRow>('SELECT * FROM credit_cards WHERE lower(trim(name)) = lower(trim(?)) AND id != ?', [name, exceptId ?? '']);
    return row ? toCard(row) : null;
  },
  async insert(db: SqlDb, c: CreditCard): Promise<void> {
    await db.run(
      `INSERT INTO credit_cards (id, name, limit_paise, outstanding_paise, outstanding_on, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [c.id, c.name, c.limit, c.outstanding, c.outstandingOn, c.notes, c.createdAt, c.updatedAt],
    );
  },
  async update(db: SqlDb, c: CreditCard): Promise<void> {
    await db.run('UPDATE credit_cards SET name = ?, limit_paise = ?, outstanding_paise = ?, outstanding_on = ?, notes = ?, updated_at = ? WHERE id = ?', [
      c.name,
      c.limit,
      c.outstanding,
      c.outstandingOn,
      c.notes,
      c.updatedAt,
      c.id,
    ]);
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM credit_cards WHERE id = ?', [id]);
    await recordTombstone(db, 'credit_cards', id, timestamp);
  },
};
