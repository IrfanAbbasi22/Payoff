import type { SqlDb } from '../sql';

export type ActivityKind =
  | 'loan_created'
  | 'loan_edited'
  | 'loan_archived'
  | 'loan_unarchived'
  | 'loan_closed'
  | 'loan_reopened'
  | 'emi_paid'
  | 'emi_partial'
  | 'payment_edited'
  | 'payment_deleted'
  | 'prepayment'
  | 'prepayment_edited'
  | 'prepayment_deleted'
  | 'balance_adjusted'
  | 'balance_adjustment_removed'
  | 'terms_changed'
  | 'terms_change_removed'
  | 'emi_changed';

export interface Activity {
  id: string;
  loanId: string;
  kind: ActivityKind;
  occurredOn: string;
  refTable: string | null;
  refId: string | null;
  summary: string;
  payload: unknown;
  createdAt: string;
}

interface ActivityRow {
  id: string;
  loan_id: string;
  kind: ActivityKind;
  occurred_on: string;
  ref_table: string | null;
  ref_id: string | null;
  summary: string;
  payload_json: string | null;
  created_at: string;
}

/** Insert-only audit log behind each loan's activity timeline. */
export const activitiesRepo = {
  async add(db: SqlDb, a: Activity): Promise<void> {
    await db.run(
      `INSERT INTO loan_activities (id, loan_id, kind, occurred_on, ref_table, ref_id, summary, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.loanId, a.kind, a.occurredOn, a.refTable, a.refId, a.summary, a.payload === undefined ? null : JSON.stringify(a.payload), a.createdAt],
    );
  },

  async listForLoan(db: SqlDb, loanId: string, limit = 100): Promise<Activity[]> {
    const rows = await db.all<ActivityRow>(
      'SELECT * FROM loan_activities WHERE loan_id = ? ORDER BY occurred_on DESC, created_at DESC LIMIT ?',
      [loanId, limit],
    );
    return rows.map((r) => ({
      id: r.id,
      loanId: r.loan_id,
      kind: r.kind,
      occurredOn: r.occurred_on,
      refTable: r.ref_table,
      refId: r.ref_id,
      summary: r.summary,
      payload: r.payload_json ? (JSON.parse(r.payload_json) as unknown) : null,
      createdAt: r.created_at,
    }));
  },
};
