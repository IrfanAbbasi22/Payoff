import type { ISODate, Loan, LoanSnapshot, Paise, ScheduleRow } from '../domain/types';
import { monthKey } from './dates';
import { asPaise } from './money';

export interface LoanWithSnapshot {
  loan: Loan;
  snapshot: LoanSnapshot;
}

export interface MonthOverview {
  month: string; // YYYY-MM
  total: Paise;
  paid: Paise;
  remaining: Paise;
  paidCount: number;
  pendingCount: number;
  overdueCount: number;
  partialCount: number;
}

export interface UpcomingInstallment {
  loanId: Loan['id'];
  loanName: string;
  row: ScheduleRow;
}

export interface PortfolioSummary {
  activeLoans: number;
  totalOutstanding: Paise;
  monthlyEmiCommitment: Paise;
  totalRepaid: Paise;
  totalPrincipalRepaid: Paise;
  totalInterestPaid: Paise;
  totalPrepaid: Paise;
  totalInterestSaved: Paise;
  totalFeesPaid: Paise;
  /** Share of principal repaid out of principal repaid + outstanding, 0..1. */
  repaymentProgress: number;
  debtFreeDate: ISODate | null;
  /** Principal scheduled to be repaid this month across active loans. */
  monthlyDebtReduction: Paise;
  thisMonth: MonthOverview;
  upcoming: UpcomingInstallment[];
  overdue: UpcomingInstallment[];
  /** Outstanding per active loan, largest first, for the distribution chart. */
  distribution: { loanId: Loan['id']; name: string; outstanding: Paise; share: number }[];
}

/** Dashboard aggregates across loans. Closed and archived loans count toward history, not commitments. */
export function summarizePortfolio(items: readonly LoanWithSnapshot[], asOf: ISODate, upcomingLimit = 5): PortfolioSummary {
  const active = items.filter((i) => i.loan.status === 'active');
  const month = monthKey(asOf);

  let outstanding = 0;
  let commitment = 0;
  let debtFree: ISODate | null = null;
  let reduction = 0;
  const monthRows: ScheduleRow[] = [];
  const upcoming: UpcomingInstallment[] = [];
  const overdue: UpcomingInstallment[] = [];

  for (const { loan, snapshot } of active) {
    outstanding += snapshot.outstanding;
    commitment += snapshot.currentEmi;
    if (snapshot.projectedCloseDate && (!debtFree || snapshot.projectedCloseDate > debtFree)) debtFree = snapshot.projectedCloseDate;
    for (const row of snapshot.schedule) {
      if (monthKey(row.dueDate) === month) {
        monthRows.push(row);
        reduction += row.principal;
      }
      if (row.status === 'paid') continue;
      if (row.pastDue) overdue.push({ loanId: loan.id, loanName: loan.name, row });
      else upcoming.push({ loanId: loan.id, loanName: loan.name, row });
    }
  }

  let repaid = 0;
  let principalRepaid = 0;
  let interestPaid = 0;
  let prepaid = 0;
  let saved = 0;
  let fees = 0;
  for (const { snapshot } of items) {
    repaid += snapshot.totals.repaid;
    principalRepaid += snapshot.totals.principalRepaid;
    interestPaid += snapshot.totals.interestPaid;
    prepaid += snapshot.totals.prepaid;
    saved += snapshot.totals.interestSaved;
    fees += snapshot.totals.feesPaid;
  }

  const byDue = (a: UpcomingInstallment, b: UpcomingInstallment) =>
    a.row.dueDate < b.row.dueDate ? -1 : a.row.dueDate > b.row.dueDate ? 1 : a.loanName.localeCompare(b.loanName);
  upcoming.sort(byDue);
  overdue.sort(byDue);

  const thisMonth: MonthOverview = {
    month,
    total: asPaise(monthRows.reduce((s, r) => s + r.emi, 0)),
    paid: asPaise(monthRows.reduce((s, r) => s + Math.min(r.paidAmount, r.emi), 0)),
    remaining: asPaise(monthRows.reduce((s, r) => s + r.dueAmount, 0)),
    paidCount: monthRows.filter((r) => r.status === 'paid').length,
    pendingCount: monthRows.filter((r) => r.status === 'pending').length,
    overdueCount: monthRows.filter((r) => r.status === 'overdue').length,
    partialCount: monthRows.filter((r) => r.status === 'partial').length,
  };

  const distribution = active
    .map(({ loan, snapshot }) => ({
      loanId: loan.id,
      name: loan.name,
      outstanding: snapshot.outstanding,
      share: outstanding > 0 ? snapshot.outstanding / outstanding : 0,
    }))
    .sort((a, b) => b.outstanding - a.outstanding);

  return {
    activeLoans: active.length,
    totalOutstanding: asPaise(outstanding),
    monthlyEmiCommitment: asPaise(commitment),
    totalRepaid: asPaise(repaid),
    totalPrincipalRepaid: asPaise(principalRepaid),
    totalInterestPaid: asPaise(interestPaid),
    totalPrepaid: asPaise(prepaid),
    totalInterestSaved: asPaise(saved),
    totalFeesPaid: asPaise(fees),
    repaymentProgress: principalRepaid + outstanding > 0 ? principalRepaid / (principalRepaid + outstanding) : 0,
    debtFreeDate: debtFree,
    monthlyDebtReduction: asPaise(reduction),
    thisMonth,
    upcoming: upcoming.slice(0, upcomingLimit),
    overdue,
    distribution,
  };
}
