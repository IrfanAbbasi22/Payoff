import type { ScheduleRow } from '../../domain/types';
import type { SqlDb } from '../sql';

/** The installments table is a projection: replaced wholesale whenever a loan is replayed. */
export const installmentsRepo = {
  async replaceForLoan(db: SqlDb, loanId: string, rows: readonly ScheduleRow[]): Promise<void> {
    await db.run('DELETE FROM installments WHERE loan_id = ?', [loanId]);
    for (const r of rows) {
      await db.run(
        `INSERT INTO installments (loan_id, seq, due_date, opening_paise, emi_paise, interest_paise, principal_paise,
           prepaid_paise, adjustment_paise, closing_paise, is_final)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [loanId, r.seq, r.dueDate, r.opening, r.emi, r.interest, r.principal, r.prepaid, r.adjustment, r.closing, r.isFinal ? 1 : 0],
      );
    }
  },

  async countForLoan(db: SqlDb, loanId: string): Promise<number> {
    const row = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM installments WHERE loan_id = ?', [loanId]);
    return row?.n ?? 0;
  },
};
