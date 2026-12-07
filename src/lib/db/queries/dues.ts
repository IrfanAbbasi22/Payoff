import type { Due, DueDateChange, DuePayment, DueSource } from '@/types/dues';
import type { ISODate, Paise } from '@/types/domain';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface DueRow {
  id: string;
  direction: Due['direction'];
  kind: Due['kind'];
  person_name: string;
  title: string;
  started_on: string;
  amount_paise: number | null;
  due_on: string | null;
  emi_paise: number | null;
  first_due: string | null;
  last_due: string | null;
  prior_received: number;
  sources_json: string | null;
  settled_on: string | null;
  settle_note: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface PaymentRow {
  id: string;
  due_id: string;
  paid_on: string;
  amount_paise: number;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface ChangeRow {
  id: string;
  due_id: string;
  from_date: string;
  to_date: string;
  reason: string | null;
  created_at: string;
  updated_at: string;
}

function readSources(json: string | null): DueSource[] {
  if (!json) return [];
  try {
    const list = JSON.parse(json) as unknown;
    return Array.isArray(list)
      ? list.filter((s): s is DueSource => typeof s?.name === 'string' && Number.isInteger(s?.amount)).map((s) => ({ name: s.name, amount: s.amount }))
      : [];
  } catch {
    return [];
  }
}

const toDue = (r: DueRow): Due => ({
  id: r.id,
  direction: r.direction,
  kind: r.kind,
  personName: r.person_name,
  title: r.title,
  startedOn: r.started_on as ISODate,
  amount: r.amount_paise as Paise | null,
  dueOn: r.due_on as ISODate | null,
  emi: r.emi_paise as Paise | null,
  firstDue: r.first_due as ISODate | null,
  lastDue: r.last_due as ISODate | null,
  priorReceived: r.prior_received,
  sources: readSources(r.sources_json),
  settledOn: r.settled_on as ISODate | null,
  settleNote: r.settle_note,
  notes: r.notes,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toPayment = (r: PaymentRow): DuePayment => ({
  id: r.id,
  dueId: r.due_id,
  paidOn: r.paid_on as ISODate,
  amount: r.amount_paise as Paise,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toChange = (r: ChangeRow): DueDateChange => ({
  id: r.id,
  dueId: r.due_id,
  fromDate: r.from_date as ISODate,
  toDate: r.to_date as ISODate,
  reason: r.reason,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const dueValues = (d: Due) => [
  d.direction,
  d.kind,
  d.personName,
  d.title,
  d.startedOn,
  d.amount,
  d.dueOn,
  d.emi,
  d.firstDue,
  d.lastDue,
  d.priorReceived,
  d.sources.length ? JSON.stringify(d.sources) : null,
  d.settledOn,
  d.settleNote,
  d.notes,
];

export const duesRepo = {
  async list(db: SqlDb): Promise<Due[]> {
    return (await db.all<DueRow>('SELECT * FROM dues ORDER BY created_at ASC, id ASC')).map(toDue);
  },
  async get(db: SqlDb, id: string): Promise<Due | null> {
    const row = await db.first<DueRow>('SELECT * FROM dues WHERE id = ?', [id]);
    return row ? toDue(row) : null;
  },
  async insert(db: SqlDb, d: Due): Promise<void> {
    await db.run(
      `INSERT INTO dues (direction, kind, person_name, title, started_on, amount_paise, due_on, emi_paise, first_due, last_due,
         prior_received, sources_json, settled_on, settle_note, notes, id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...dueValues(d), d.id, d.createdAt, d.updatedAt],
    );
  },
  async update(db: SqlDb, d: Due): Promise<void> {
    await db.run(
      `UPDATE dues SET direction = ?, kind = ?, person_name = ?, title = ?, started_on = ?, amount_paise = ?, due_on = ?, emi_paise = ?,
         first_due = ?, last_due = ?, prior_received = ?, sources_json = ?, settled_on = ?, settle_note = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [...dueValues(d), d.updatedAt, d.id],
    );
  },
  /** Deletes the due and (by cascade) its payments and date changes. */
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM dues WHERE id = ?', [id]);
    await recordTombstone(db, 'dues', id, timestamp);
  },
};

export const duePaymentsRepo = {
  async listAll(db: SqlDb): Promise<DuePayment[]> {
    return (await db.all<PaymentRow>('SELECT * FROM due_payments')).map(toPayment);
  },
  async listForDue(db: SqlDb, dueId: string): Promise<DuePayment[]> {
    return (await db.all<PaymentRow>('SELECT * FROM due_payments WHERE due_id = ?', [dueId])).map(toPayment);
  },
  async get(db: SqlDb, id: string): Promise<DuePayment | null> {
    const row = await db.first<PaymentRow>('SELECT * FROM due_payments WHERE id = ?', [id]);
    return row ? toPayment(row) : null;
  },
  async insert(db: SqlDb, p: DuePayment): Promise<void> {
    await db.run('INSERT INTO due_payments (id, due_id, paid_on, amount_paise, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      p.id,
      p.dueId,
      p.paidOn,
      p.amount,
      p.note,
      p.createdAt,
      p.updatedAt,
    ]);
  },
  async update(db: SqlDb, p: DuePayment): Promise<void> {
    await db.run('UPDATE due_payments SET paid_on = ?, amount_paise = ?, note = ?, updated_at = ? WHERE id = ?', [p.paidOn, p.amount, p.note, p.updatedAt, p.id]);
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM due_payments WHERE id = ?', [id]);
    await recordTombstone(db, 'due_payments', id, timestamp);
  },
};

export const dueChangesRepo = {
  async listAll(db: SqlDb): Promise<DueDateChange[]> {
    return (await db.all<ChangeRow>('SELECT * FROM due_date_changes')).map(toChange);
  },
  async insert(db: SqlDb, c: DueDateChange): Promise<void> {
    await db.run('INSERT INTO due_date_changes (id, due_id, from_date, to_date, reason, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      c.id,
      c.dueId,
      c.fromDate,
      c.toDate,
      c.reason,
      c.createdAt,
      c.updatedAt,
    ]);
  },
};
