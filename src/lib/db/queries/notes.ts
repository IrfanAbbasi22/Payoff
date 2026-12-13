import type { NoteColor, StickyNote } from '@/types/notes';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface NoteRow {
  id: string;
  title: string;
  body: string;
  color: string;
  pinned: number;
  created_at: string;
  updated_at: string;
}

const toNote = (r: NoteRow): StickyNote => ({
  id: r.id,
  title: r.title,
  body: r.body,
  color: r.color as NoteColor,
  pinned: r.pinned === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const notesRepo = {
  /** Pinned first, then the latest edited. */
  async list(db: SqlDb): Promise<StickyNote[]> {
    return (await db.all<NoteRow>('SELECT * FROM sticky_notes ORDER BY pinned DESC, updated_at DESC, id ASC')).map(toNote);
  },
  async get(db: SqlDb, id: string): Promise<StickyNote | null> {
    const row = await db.first<NoteRow>('SELECT * FROM sticky_notes WHERE id = ?', [id]);
    return row ? toNote(row) : null;
  },
  async insert(db: SqlDb, n: StickyNote): Promise<void> {
    await db.run('INSERT INTO sticky_notes (id, title, body, color, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      n.id,
      n.title,
      n.body,
      n.color,
      n.pinned ? 1 : 0,
      n.createdAt,
      n.updatedAt,
    ]);
  },
  async update(db: SqlDb, n: StickyNote): Promise<void> {
    await db.run('UPDATE sticky_notes SET title = ?, body = ?, color = ?, pinned = ?, updated_at = ? WHERE id = ?', [
      n.title,
      n.body,
      n.color,
      n.pinned ? 1 : 0,
      n.updatedAt,
      n.id,
    ]);
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM sticky_notes WHERE id = ?', [id]);
    await recordTombstone(db, 'sticky_notes', id, timestamp);
  },
};
