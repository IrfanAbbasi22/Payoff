import type {
  BalanceAdjustment,
  EmiPayment,
  LoanFacts,
  LoanId,
  Prepayment,
  PrepaymentEffect,
  TermsChange,
} from '../../domain/types';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

// --- EMI payments ------------------------------------------------------------

interface PaymentRow {
  id: string;
  loan_id: string;
  installment_seq: number;
  paid_on: string;
  amount_paise: number;
  charges_paise: number;
  mode: EmiPayment['mode'];
  reference: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface StoredPayment extends EmiPayment {
  createdAt: string;
  updatedAt: string;
}

function toPayment(r: PaymentRow): StoredPayment {
  return {
    id: r.id,
    loanId: r.loan_id as LoanId,
    installmentSeq: r.installment_seq,
    paidOn: r.paid_on as EmiPayment['paidOn'],
    amount: r.amount_paise as EmiPayment['amount'],
    charges: r.charges_paise as EmiPayment['charges'],
    mode: r.mode,
    reference: r.reference,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export interface PaymentFilter {
  loanId?: string;
  from?: string;
  to?: string;
}

export const paymentsRepo = {
  async listForLoan(db: SqlDb, loanId: string): Promise<StoredPayment[]> {
    const rows = await db.all<PaymentRow>(
      'SELECT * FROM emi_payments WHERE loan_id = ? AND deleted_at IS NULL ORDER BY paid_on ASC, created_at ASC',
      [loanId],
    );
    return rows.map(toPayment);
  },

  async list(db: SqlDb, filter: PaymentFilter = {}): Promise<StoredPayment[]> {
    const where = ['deleted_at IS NULL'];
    const params: string[] = [];
    if (filter.loanId) {
      where.push('loan_id = ?');
      params.push(filter.loanId);
    }
    if (filter.from) {
      where.push('paid_on >= ?');
      params.push(filter.from);
    }
    if (filter.to) {
      where.push('paid_on <= ?');
      params.push(filter.to);
    }
    const rows = await db.all<PaymentRow>(
      `SELECT * FROM emi_payments WHERE ${where.join(' AND ')} ORDER BY paid_on DESC, created_at DESC`,
      params,
    );
    return rows.map(toPayment);
  },

  async get(db: SqlDb, id: string): Promise<StoredPayment | null> {
    const row = await db.first<PaymentRow>('SELECT * FROM emi_payments WHERE id = ? AND deleted_at IS NULL', [id]);
    return row ? toPayment(row) : null;
  },

  async findByReference(db: SqlDb, loanId: string, reference: string, excludeId?: string): Promise<StoredPayment | null> {
    const row = await db.first<PaymentRow>(
      'SELECT * FROM emi_payments WHERE loan_id = ? AND reference = ? AND deleted_at IS NULL AND id != ?',
      [loanId, reference, excludeId ?? ''],
    );
    return row ? toPayment(row) : null;
  },

  async insert(db: SqlDb, p: EmiPayment, timestamp: string): Promise<void> {
    await db.run(
      `INSERT INTO emi_payments (id, loan_id, installment_seq, paid_on, amount_paise, charges_paise, mode, reference,
         notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id, p.loanId, p.installmentSeq, p.paidOn, p.amount, p.charges, p.mode, p.reference, p.notes, timestamp, timestamp],
    );
  },

  async update(db: SqlDb, p: EmiPayment, timestamp: string): Promise<void> {
    await db.run(
      `UPDATE emi_payments SET installment_seq = ?, paid_on = ?, amount_paise = ?, charges_paise = ?, mode = ?,
         reference = ?, notes = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [p.installmentSeq, p.paidOn, p.amount, p.charges, p.mode, p.reference, p.notes, timestamp, p.id],
    );
  },

  async softDelete(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('UPDATE emi_payments SET deleted_at = ?, updated_at = ? WHERE id = ?', [timestamp, timestamp, id]);
  },
};

// --- Prepayments ---------------------------------------------------------------

interface PrepaymentRow {
  id: string;
  loan_id: string;
  effective_date: string;
  amount_paise: number;
  fee_paise: number;
  strategy: Prepayment['strategy'];
  mode: Prepayment['mode'];
  reference: string | null;
  notes: string | null;
}

function toPrepayment(r: PrepaymentRow): Prepayment {
  return {
    id: r.id,
    loanId: r.loan_id as LoanId,
    effectiveDate: r.effective_date as Prepayment['effectiveDate'],
    amount: r.amount_paise as Prepayment['amount'],
    fee: r.fee_paise as Prepayment['fee'],
    strategy: r.strategy,
    mode: r.mode,
    reference: r.reference,
    notes: r.notes,
  };
}

export const prepaymentsRepo = {
  async listForLoan(db: SqlDb, loanId: string): Promise<Prepayment[]> {
    const rows = await db.all<PrepaymentRow>(
      'SELECT * FROM prepayments WHERE loan_id = ? AND deleted_at IS NULL ORDER BY effective_date ASC, created_at ASC',
      [loanId],
    );
    return rows.map(toPrepayment);
  },

  async get(db: SqlDb, id: string): Promise<Prepayment | null> {
    const row = await db.first<PrepaymentRow>('SELECT * FROM prepayments WHERE id = ? AND deleted_at IS NULL', [id]);
    return row ? toPrepayment(row) : null;
  },

  async findByReference(db: SqlDb, loanId: string, reference: string, excludeId?: string): Promise<Prepayment | null> {
    const row = await db.first<PrepaymentRow>(
      'SELECT * FROM prepayments WHERE loan_id = ? AND reference = ? AND deleted_at IS NULL AND id != ?',
      [loanId, reference, excludeId ?? ''],
    );
    return row ? toPrepayment(row) : null;
  },

  async insert(db: SqlDb, p: Prepayment, timestamp: string): Promise<void> {
    await db.run(
      `INSERT INTO prepayments (id, loan_id, effective_date, amount_paise, fee_paise, strategy, mode, reference, notes,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id, p.loanId, p.effectiveDate, p.amount, p.fee, p.strategy, p.mode, p.reference, p.notes, timestamp, timestamp],
    );
  },

  async update(db: SqlDb, p: Prepayment, timestamp: string): Promise<void> {
    await db.run(
      `UPDATE prepayments SET effective_date = ?, amount_paise = ?, fee_paise = ?, strategy = ?, mode = ?, reference = ?,
         notes = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [p.effectiveDate, p.amount, p.fee, p.strategy, p.mode, p.reference, p.notes, timestamp, p.id],
    );
  },

  async softDelete(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('UPDATE prepayments SET deleted_at = ?, updated_at = ? WHERE id = ?', [timestamp, timestamp, id]);
  },

  /** Store the engine's latest view of each prepayment's impact, for history screens. */
  async saveEffects(db: SqlDb, effects: readonly PrepaymentEffect[]): Promise<void> {
    for (const e of effects) {
      await db.run(
        `UPDATE prepayments SET principal_before_paise = ?, principal_after_paise = ?, emi_before_paise = ?,
           emi_after_paise = ?, remaining_before = ?, remaining_after = ?, interest_saved_paise = ?
         WHERE id = ?`,
        [e.principalBefore, e.principalAfter, e.emiBefore, e.emiAfter, e.remainingBefore, e.remainingAfter, e.interestSaved, e.prepaymentId],
      );
    }
  },
};

// --- Balance adjustments and terms changes -------------------------------------

interface AdjustmentRow {
  id: string;
  loan_id: string;
  as_of_date: string;
  lender_paise: number;
  then_keep: BalanceAdjustment['thenKeep'];
  source: BalanceAdjustment['source'];
  reason: string | null;
}

interface TermsRow {
  id: string;
  loan_id: string;
  effective_date: string;
  new_rate_bp: number | null;
  new_emi_paise: number | null;
  reason: string | null;
}

function toAdjustment(r: AdjustmentRow): BalanceAdjustment {
  return {
    id: r.id,
    loanId: r.loan_id as LoanId,
    asOfDate: r.as_of_date as BalanceAdjustment['asOfDate'],
    lenderBalance: r.lender_paise as BalanceAdjustment['lenderBalance'],
    thenKeep: r.then_keep,
    source: r.source,
    reason: r.reason,
  };
}

export const adjustmentsRepo = {
  async get(db: SqlDb, id: string): Promise<BalanceAdjustment | null> {
    const row = await db.first<AdjustmentRow>('SELECT * FROM balance_adjustments WHERE id = ?', [id]);
    return row ? toAdjustment(row) : null;
  },

  async insert(db: SqlDb, a: BalanceAdjustment, calculated: number, timestamp: string): Promise<void> {
    await db.run(
      `INSERT INTO balance_adjustments (id, loan_id, as_of_date, calculated_paise, lender_paise, then_keep, source, reason, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [a.id, a.loanId, a.asOfDate, calculated, a.lenderBalance, a.thenKeep, a.source, a.reason, timestamp, timestamp],
    );
  },

  /** Corrections are removed outright; the activity log keeps what they were. */
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM balance_adjustments WHERE id = ?', [id]);
    await recordTombstone(db, 'balance_adjustments', id, timestamp);
  },

  async listForLoan(db: SqlDb, loanId: string): Promise<BalanceAdjustment[]> {
    const rows = await db.all<AdjustmentRow>(
      'SELECT * FROM balance_adjustments WHERE loan_id = ? ORDER BY as_of_date ASC, created_at ASC',
      [loanId],
    );
    return rows.map(toAdjustment);
  },
};

export const termsChangesRepo = {
  async insert(db: SqlDb, t: TermsChange, timestamp: string): Promise<void> {
    await db.run(
      `INSERT INTO terms_changes (id, loan_id, effective_date, new_rate_bp, new_emi_paise, reason, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [t.id, t.loanId, t.effectiveDate, t.newRate, t.newEmi, t.reason, timestamp, timestamp],
    );
  },

  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM terms_changes WHERE id = ?', [id]);
    await recordTombstone(db, 'terms_changes', id, timestamp);
  },

  async listForLoan(db: SqlDb, loanId: string): Promise<TermsChange[]> {
    const rows = await db.all<TermsRow>(
      'SELECT * FROM terms_changes WHERE loan_id = ? ORDER BY effective_date ASC, created_at ASC',
      [loanId],
    );
    return rows.map((r) => ({
      id: r.id,
      loanId: r.loan_id as LoanId,
      effectiveDate: r.effective_date as TermsChange['effectiveDate'],
      newRate: r.new_rate_bp as TermsChange['newRate'],
      newEmi: r.new_emi_paise as TermsChange['newEmi'],
      reason: r.reason,
    }));
  },
};

/** All active facts for one loan, in the shape the engine replays. */
export async function loadFacts(db: SqlDb, loanId: string): Promise<LoanFacts & { payments: StoredPayment[] }> {
  const [payments, prepayments, adjustments, termsChanges] = await Promise.all([
    paymentsRepo.listForLoan(db, loanId),
    prepaymentsRepo.listForLoan(db, loanId),
    adjustmentsRepo.listForLoan(db, loanId),
    termsChangesRepo.listForLoan(db, loanId),
  ]);
  return { payments, prepayments, adjustments, termsChanges };
}
