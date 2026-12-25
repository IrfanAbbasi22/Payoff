import type { ISODate } from '@/types/domain';
import type { DepositKind, Target, TargetDeposit, TargetPause, TargetPayout } from '@/types/targets';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface TargetRow {
  id: string;
  name: string;
  kind: Target['kind'];
  frequency: Target['frequency'];
  start_date: string;
  period_count: number;
  start_paise: number;
  step_paise: number;
  goal_paise: number | null;
  missed_rule: Target['missedRule'];
  account_label: string | null;
  alloc_due_id: string | null;
  alloc_loan_id: string | null;
  color: string;
  icon: string;
  notes: string | null;
  archived_on: string | null;
  created_at: string;
  updated_at: string;
}

interface DepositRow {
  id: string;
  target_id: string;
  seq: number | null;
  kind: DepositKind;
  planned_paise: number | null;
  amount_paise: number;
  paid_on: string;
  source: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface PauseRow {
  id: string;
  target_id: string;
  paused_on: string;
  resumed_on: string | null;
  created_at: string;
  updated_at: string;
}

interface PayoutRow {
  id: string;
  target_id: string;
  paid_on: string;
  amount_paise: number;
  due_id: string | null;
  loan_id: string | null;
  payment_id: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

const toTarget = (r: TargetRow): Target => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  frequency: r.frequency,
  startDate: r.start_date as ISODate,
  count: r.period_count,
  startAmount: r.start_paise,
  step: r.step_paise,
  goalTotal: r.goal_paise,
  missedRule: r.missed_rule,
  accountLabel: r.account_label,
  allocDueId: r.alloc_due_id,
  allocLoanId: r.alloc_loan_id,
  color: r.color,
  icon: r.icon as Target['icon'],
  notes: r.notes,
  archivedOn: r.archived_on as ISODate | null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toDeposit = (r: DepositRow): TargetDeposit => ({
  id: r.id,
  targetId: r.target_id,
  seq: r.seq,
  kind: r.kind,
  planned: r.planned_paise,
  amount: r.amount_paise,
  paidOn: r.paid_on as ISODate,
  source: r.source,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toPause = (r: PauseRow): TargetPause => ({
  id: r.id,
  targetId: r.target_id,
  pausedOn: r.paused_on as ISODate,
  resumedOn: r.resumed_on as ISODate | null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toPayout = (r: PayoutRow): TargetPayout => ({
  id: r.id,
  targetId: r.target_id,
  paidOn: r.paid_on as ISODate,
  amount: r.amount_paise,
  dueId: r.due_id,
  loanId: r.loan_id,
  paymentId: r.payment_id,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const targetValues = (t: Target) => [
  t.name,
  t.kind,
  t.frequency,
  t.startDate,
  t.count,
  t.startAmount,
  t.step,
  t.goalTotal,
  t.missedRule,
  t.accountLabel,
  t.allocDueId,
  t.allocLoanId,
  t.color,
  t.icon,
  t.notes,
  t.archivedOn,
];

export const targetsRepo = {
  async list(db: SqlDb): Promise<Target[]> {
    return (await db.all<TargetRow>('SELECT * FROM savings_targets ORDER BY created_at ASC, id ASC')).map(toTarget);
  },
  async get(db: SqlDb, id: string): Promise<Target | null> {
    const row = await db.first<TargetRow>('SELECT * FROM savings_targets WHERE id = ?', [id]);
    return row ? toTarget(row) : null;
  },
  async insert(db: SqlDb, t: Target): Promise<void> {
    await db.run(
      `INSERT INTO savings_targets (name, kind, frequency, start_date, period_count, start_paise, step_paise, goal_paise, missed_rule,
         account_label, alloc_due_id, alloc_loan_id, color, icon, notes, archived_on, id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...targetValues(t), t.id, t.createdAt, t.updatedAt],
    );
  },
  async update(db: SqlDb, t: Target): Promise<void> {
    await db.run(
      `UPDATE savings_targets SET name = ?, kind = ?, frequency = ?, start_date = ?, period_count = ?, start_paise = ?, step_paise = ?,
         goal_paise = ?, missed_rule = ?, account_label = ?, alloc_due_id = ?, alloc_loan_id = ?, color = ?, icon = ?, notes = ?,
         archived_on = ?, updated_at = ?
       WHERE id = ?`,
      [...targetValues(t), t.updatedAt, t.id],
    );
  },
  /** Deletes the target and (by cascade) its deposits, pauses and payouts. */
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM savings_targets WHERE id = ?', [id]);
    await recordTombstone(db, 'savings_targets', id, timestamp);
  },
};

export const depositsRepo = {
  async listAll(db: SqlDb): Promise<TargetDeposit[]> {
    return (await db.all<DepositRow>('SELECT * FROM target_deposits')).map(toDeposit);
  },
  async listForTarget(db: SqlDb, targetId: string): Promise<TargetDeposit[]> {
    return (await db.all<DepositRow>('SELECT * FROM target_deposits WHERE target_id = ?', [targetId])).map(toDeposit);
  },
  async get(db: SqlDb, id: string): Promise<TargetDeposit | null> {
    const row = await db.first<DepositRow>('SELECT * FROM target_deposits WHERE id = ?', [id]);
    return row ? toDeposit(row) : null;
  },
  /** Insert, or replace the row with the same id (a period recorded again). */
  async upsert(db: SqlDb, d: TargetDeposit): Promise<void> {
    await db.run(
      `INSERT INTO target_deposits (id, target_id, seq, kind, planned_paise, amount_paise, paid_on, source, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, planned_paise = excluded.planned_paise, amount_paise = excluded.amount_paise,
         paid_on = excluded.paid_on, source = excluded.source, note = excluded.note, updated_at = excluded.updated_at`,
      [d.id, d.targetId, d.seq, d.kind, d.planned, d.amount, d.paidOn, d.source, d.note, d.createdAt, d.updatedAt],
    );
  },
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM target_deposits WHERE id = ?', [id]);
    await recordTombstone(db, 'target_deposits', id, timestamp);
  },
};

export const pausesRepo = {
  async listAll(db: SqlDb): Promise<TargetPause[]> {
    return (await db.all<PauseRow>('SELECT * FROM target_pauses')).map(toPause);
  },
  async listForTarget(db: SqlDb, targetId: string): Promise<TargetPause[]> {
    return (await db.all<PauseRow>('SELECT * FROM target_pauses WHERE target_id = ? ORDER BY paused_on', [targetId])).map(toPause);
  },
  async insert(db: SqlDb, p: TargetPause): Promise<void> {
    await db.run('INSERT INTO target_pauses (id, target_id, paused_on, resumed_on, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
      p.id,
      p.targetId,
      p.pausedOn,
      p.resumedOn,
      p.createdAt,
      p.updatedAt,
    ]);
  },
  async update(db: SqlDb, p: TargetPause): Promise<void> {
    await db.run('UPDATE target_pauses SET paused_on = ?, resumed_on = ?, updated_at = ? WHERE id = ?', [p.pausedOn, p.resumedOn, p.updatedAt, p.id]);
  },
};

export const payoutsRepo = {
  async listAll(db: SqlDb): Promise<TargetPayout[]> {
    return (await db.all<PayoutRow>('SELECT * FROM target_payouts')).map(toPayout);
  },
  async listForTarget(db: SqlDb, targetId: string): Promise<TargetPayout[]> {
    return (await db.all<PayoutRow>('SELECT * FROM target_payouts WHERE target_id = ?', [targetId])).map(toPayout);
  },
  async insert(db: SqlDb, p: TargetPayout): Promise<void> {
    await db.run(
      `INSERT INTO target_payouts (id, target_id, paid_on, amount_paise, due_id, loan_id, payment_id, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id, p.targetId, p.paidOn, p.amount, p.dueId, p.loanId, p.paymentId, p.note, p.createdAt, p.updatedAt],
    );
  },
};
