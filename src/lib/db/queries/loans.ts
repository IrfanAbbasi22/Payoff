import type { Loan, LoanId } from '@/types/domain';
import { recordTombstone } from '../migrations';
import type { SqlDb } from '../sql';

interface LoanRow {
  id: string;
  name: string;
  lender: string;
  category: Loan['category'];
  original_amount_paise: number;
  principal_paise: number;
  annual_rate_bp: number;
  interest_type: Loan['interestType'];
  tenure_months: number;
  emi_paise: number;
  emi_day: number;
  start_date: string;
  first_emi_date: string;
  emi_rounding: Loan['emiRounding'];
  prepay_accrual: Loan['prepayAccrual'];
  broken_period: Loan['brokenPeriod'];
  status: Loan['status'];
  closed_on: string | null;
  closure_kind: Loan['closureKind'];
  prior_emis: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredLoan extends Loan {
  createdAt: string;
  updatedAt: string;
}

function toLoan(r: LoanRow): StoredLoan {
  return {
    id: r.id as LoanId,
    name: r.name,
    lender: r.lender,
    category: r.category,
    originalAmount: r.original_amount_paise as Loan['originalAmount'],
    principal: r.principal_paise as Loan['principal'],
    annualRate: r.annual_rate_bp as Loan['annualRate'],
    interestType: r.interest_type,
    tenureMonths: r.tenure_months,
    emi: r.emi_paise as Loan['emi'],
    emiDay: r.emi_day,
    startDate: r.start_date as Loan['startDate'],
    firstEmiDate: r.first_emi_date as Loan['firstEmiDate'],
    emiRounding: r.emi_rounding,
    prepayAccrual: r.prepay_accrual,
    brokenPeriod: r.broken_period,
    status: r.status,
    closedOn: r.closed_on as Loan['closedOn'],
    closureKind: r.closure_kind,
    priorEmis: r.prior_emis ?? null,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const loansRepo = {
  async list(db: SqlDb): Promise<StoredLoan[]> {
    const rows = await db.all<LoanRow>('SELECT * FROM loans ORDER BY created_at ASC');
    return rows.map(toLoan);
  },

  async get(db: SqlDb, id: string): Promise<StoredLoan | null> {
    const row = await db.first<LoanRow>('SELECT * FROM loans WHERE id = ?', [id]);
    return row ? toLoan(row) : null;
  },

  async insert(db: SqlDb, loan: Loan, timestamp: string): Promise<void> {
    await db.run(
      `INSERT INTO loans (id, name, lender, category, original_amount_paise, principal_paise, annual_rate_bp,
         interest_type, tenure_months, emi_paise, emi_day, start_date, first_emi_date, emi_rounding,
         prepay_accrual, broken_period, status, closed_on, closure_kind, notes, prior_emis, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        loan.id,
        loan.name,
        loan.lender,
        loan.category,
        loan.originalAmount,
        loan.principal,
        loan.annualRate,
        loan.interestType,
        loan.tenureMonths,
        loan.emi,
        loan.emiDay,
        loan.startDate,
        loan.firstEmiDate,
        loan.emiRounding,
        loan.prepayAccrual,
        loan.brokenPeriod,
        loan.status,
        loan.closedOn,
        loan.closureKind,
        loan.notes,
        loan.priorEmis ?? null,
        timestamp,
        timestamp,
      ],
    );
  },

  async update(db: SqlDb, loan: Loan, timestamp: string): Promise<void> {
    await db.run(
      `UPDATE loans SET name = ?, lender = ?, category = ?, original_amount_paise = ?, principal_paise = ?,
         annual_rate_bp = ?, interest_type = ?, tenure_months = ?, emi_paise = ?, emi_day = ?, start_date = ?,
         first_emi_date = ?, emi_rounding = ?, prepay_accrual = ?, broken_period = ?, status = ?, closed_on = ?,
         closure_kind = ?, notes = ?, prior_emis = ?, updated_at = ?
       WHERE id = ?`,
      [
        loan.name,
        loan.lender,
        loan.category,
        loan.originalAmount,
        loan.principal,
        loan.annualRate,
        loan.interestType,
        loan.tenureMonths,
        loan.emi,
        loan.emiDay,
        loan.startDate,
        loan.firstEmiDate,
        loan.emiRounding,
        loan.prepayAccrual,
        loan.brokenPeriod,
        loan.status,
        loan.closedOn,
        loan.closureKind,
        loan.notes,
        loan.priorEmis ?? null,
        timestamp,
        loan.id,
      ],
    );
  },

  /** Deletes the loan and (by cascade) everything recorded against it. */
  async remove(db: SqlDb, id: string, timestamp: string): Promise<void> {
    await db.run('DELETE FROM loans WHERE id = ?', [id]);
    await recordTombstone(db, 'loans', id, timestamp);
  },
};
