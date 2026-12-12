import type { ISODate, Loan, LoanFacts, LoanSnapshot, Paise, PaymentMode } from '@/types/domain';
import { monthKey } from '@/lib/engine/dates';
import type { PortfolioSummary } from '@/lib/engine/portfolio';
import { formatDate, formatINR, formatMonth, formatPercentBp } from '@/utils/format';
import { notesToPlainText } from '@/utils/richText';

/** The subset of LoanState that reports need (kept structural so the lib does not depend on services). */
export interface ReportLoan {
  loan: Loan;
  facts: LoanFacts;
  snapshot: LoanSnapshot;
}

export interface MonthlyOutflow {
  month: string; // YYYY-MM
  emi: Paise;
  prepaid: Paise;
  charges: Paise;
  total: Paise;
}

export interface LoanReportRow {
  loanId: string;
  name: string;
  lender: string;
  status: Loan['status'];
  borrowed: Paise;
  principalRepaid: Paise;
  interestPaid: Paise;
  fees: Paise;
  outstanding: Paise;
  interestSaved: Paise;
}

export interface Report {
  from: string; // YYYY-MM
  to: string; // YYYY-MM
  months: MonthlyOutflow[];
  loans: LoanReportRow[];
  totals: {
    borrowed: Paise;
    paid: Paise;
    principalRepaid: Paise;
    interestPaid: Paise;
    fees: Paise;
    outstanding: Paise;
    interestSaved: Paise;
  };
}

function addMonth(key: string, n: number): string {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7)) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}-${String(mm + 1).padStart(2, '0')}`;
}

/** Money that actually left your account, month by month, plus lifetime totals per loan. */
export function buildReport(items: readonly ReportLoan[], asOf: ISODate, monthsBack = 12): Report {
  const to = monthKey(asOf);
  const from = addMonth(to, -(monthsBack - 1));
  const byMonth = new Map<string, MonthlyOutflow>();
  for (let k = from; k <= to; k = addMonth(k, 1)) {
    byMonth.set(k, { month: k, emi: 0 as Paise, prepaid: 0 as Paise, charges: 0 as Paise, total: 0 as Paise });
  }
  const bump = (date: string, field: 'emi' | 'prepaid' | 'charges', amount: number) => {
    const m = byMonth.get(date.slice(0, 7));
    if (!m || amount === 0) return;
    m[field] = (m[field] + amount) as Paise;
    m.total = (m.total + amount) as Paise;
  };
  for (const { facts } of items) {
    for (const p of facts.payments) {
      bump(p.paidOn, 'emi', p.amount);
      bump(p.paidOn, 'charges', p.charges);
    }
    for (const p of facts.prepayments) {
      bump(p.effectiveDate, 'prepaid', p.amount);
      bump(p.effectiveDate, 'charges', p.fee);
    }
  }

  const loans: LoanReportRow[] = items.map(({ loan, snapshot }) => ({
    loanId: loan.id,
    name: loan.name,
    lender: loan.lender,
    status: loan.status,
    borrowed: loan.principal,
    principalRepaid: snapshot.totals.principalRepaid,
    interestPaid: snapshot.totals.interestPaid,
    fees: snapshot.totals.feesPaid,
    outstanding: snapshot.outstanding,
    interestSaved: snapshot.totals.interestSaved,
  }));
  const sum = (f: (r: LoanReportRow) => number) => loans.reduce((s, r) => s + f(r), 0) as Paise;
  return {
    from,
    to,
    months: [...byMonth.values()],
    loans,
    totals: {
      borrowed: sum((r) => r.borrowed),
      paid: sum((r) => r.principalRepaid + r.interestPaid + r.fees),
      principalRepaid: sum((r) => r.principalRepaid),
      interestPaid: sum((r) => r.interestPaid),
      fees: sum((r) => r.fees),
      outstanding: sum((r) => (r.status === 'closed' ? 0 : r.outstanding)),
      interestSaved: sum((r) => r.interestSaved),
    },
  };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Plain number in rupees for spreadsheets (no ₹ or grouping). */
const rs = (paise: number) => (paise / 100).toFixed(2);

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  // Leading =,+,-,@ would run as a formula in Excel/Sheets.
  const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const MODE_LABEL: Record<PaymentMode, string> = {
  auto_debit: 'Auto-debit',
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
  cash: 'Cash',
  other: 'Other',
};

/** Every EMI payment and prepayment across loans, newest first. */
export function paymentsCsv(items: readonly ReportLoan[]): string {
  const rows: { date: string; cells: (string | number | null)[] }[] = [];
  for (const { loan, facts } of items) {
    for (const p of facts.payments) {
      rows.push({
        date: p.paidOn,
        cells: [p.paidOn, loan.name, loan.lender, 'EMI', p.installmentSeq, rs(p.amount), rs(p.charges), MODE_LABEL[p.mode], p.reference, notesToPlainText(p.notes) || null],
      });
    }
    for (const p of facts.prepayments) {
      rows.push({
        date: p.effectiveDate,
        cells: [
          p.effectiveDate,
          loan.name,
          loan.lender,
          p.strategy === 'reduce_emi' ? 'Prepayment (reduce EMI)' : 'Prepayment (reduce tenure)',
          null,
          rs(p.amount),
          rs(p.fee),
          MODE_LABEL[p.mode],
          p.reference,
          notesToPlainText(p.notes) || null,
        ],
      });
    }
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  return toCsv(
    ['Date', 'Loan', 'Lender', 'Type', 'EMI #', 'Amount (INR)', 'Charges (INR)', 'Mode', 'Reference', 'Notes'],
    rows.map((r) => r.cells),
  );
}

export function loansCsv(items: readonly ReportLoan[]): string {
  return toCsv(
    [
      'Loan', 'Lender', 'Status', 'Principal (INR)', 'Rate % p.a.', 'Interest type', 'EMI (INR)', 'Tenure (months)', 'Start date',
      'Outstanding (INR)', 'Principal repaid (INR)', 'Interest paid (INR)', 'Fees (INR)', 'Interest remaining est. (INR)',
      'Interest saved est. (INR)', 'Projected close',
    ],
    items.map(({ loan, snapshot: s }) => [
      loan.name,
      loan.lender,
      loan.status,
      rs(loan.principal),
      (loan.annualRate / 100).toFixed(2),
      loan.interestType,
      rs(s.currentEmi || loan.emi),
      loan.tenureMonths,
      loan.startDate,
      rs(s.outstanding),
      rs(s.totals.principalRepaid),
      rs(s.totals.interestPaid),
      rs(s.totals.feesPaid),
      rs(s.totals.interestRemaining),
      rs(s.totals.interestSaved),
      s.projectedCloseDate,
    ]),
  );
}

export function scheduleCsv(item: ReportLoan): string {
  return toCsv(
    ['EMI #', 'Due date', 'Opening (INR)', 'EMI (INR)', 'Interest (INR)', 'Principal (INR)', 'Prepaid (INR)', 'Adjustment (INR)', 'Closing (INR)', 'Paid (INR)', 'Status'],
    item.snapshot.schedule.map((r) => [
      r.number, r.dueDate, rs(r.opening), rs(r.emi), rs(r.interest), rs(r.principal), rs(r.prepaid), rs(r.adjustment), rs(r.closing), rs(r.paidAmount),
      r.pastDue ? 'overdue' : r.status,
    ]),
  );
}

// ---------------------------------------------------------------------------
// PDF (HTML printed by the browser)
// ---------------------------------------------------------------------------

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

export function reportHtml(items: readonly ReportLoan[], portfolio: PortfolioSummary | null, asOf: ISODate): string {
  const report = buildReport(items, asOf);
  const e = escapeHtml;
  const money = (p: number) => e(formatINR(p, { decimals: 'never' }));
  const card = (label: string, value: string) => `<div class="card"><div class="label">${e(label)}</div><div class="value">${value}</div></div>`;
  const activeLoans = items.filter((i) => i.loan.status === 'active');

  const loanSections = items
    .map(({ loan, snapshot: s, facts }) => {
      const upcoming = s.schedule.filter((r) => r.status !== 'paid').slice(0, 6);
      const prepayRows = facts.prepayments
        .map((p) => {
          const eff = s.prepaymentEffects.find((x) => x.prepaymentId === p.id);
          return `<tr><td>${e(formatDate(p.effectiveDate))}</td><td class="n">${money(p.amount)}</td><td>${p.strategy === 'reduce_emi' ? 'Reduce EMI' : 'Reduce tenure'}</td><td class="n">${eff ? money(eff.interestSaved) : '—'}</td></tr>`;
        })
        .join('');
      return `
<section>
  <h2>${e(loan.name)} <span class="muted">· ${e(loan.lender)} · ${e(loan.status)}</span></h2>
  <table class="kv">
    <tr><td>Principal</td><td class="n">${money(loan.principal)}</td><td>Rate</td><td class="n">${e(formatPercentBp(loan.annualRate))} ${loan.interestType}</td></tr>
    <tr><td>EMI</td><td class="n">${money(s.currentEmi || loan.emi)}</td><td>Outstanding</td><td class="n">${money(s.outstanding)}</td></tr>
    <tr><td>Principal repaid</td><td class="n">${money(s.totals.principalRepaid)}</td><td>Interest paid</td><td class="n">${money(s.totals.interestPaid)}</td></tr>
    <tr><td>EMIs left</td><td class="n">${s.remainingInstallments}</td><td>Projected close</td><td class="n">${s.projectedCloseDate ? e(formatDate(s.projectedCloseDate)) : '—'}</td></tr>
  </table>
  ${
    upcoming.length && loan.status === 'active'
      ? `<h3>Next EMIs</h3><table><tr><th>#</th><th>Due</th><th class="n">EMI</th><th class="n">Interest</th><th class="n">Principal</th><th>Status</th></tr>${upcoming
          .map(
            (r) =>
              `<tr><td>${r.number}</td><td>${e(formatDate(r.dueDate))}</td><td class="n">${money(r.emi)}</td><td class="n">${money(r.interest)}</td><td class="n">${money(r.principal)}</td><td>${r.pastDue ? 'Overdue' : r.status}</td></tr>`,
          )
          .join('')}</table>`
      : ''
  }
  ${prepayRows ? `<h3>Prepayments</h3><table><tr><th>Date</th><th class="n">Amount</th><th>Option</th><th class="n">Interest saved (est.)</th></tr>${prepayRows}</table>` : ''}
</section>`;
    })
    .join('');

  return `<!doctype html>
<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Payoff report</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, 'Segoe UI', sans-serif; color: #111827; margin: 28px; font-size: 12px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 15px; margin: 24px 0 8px; border-top: 1px solid #e5e7eb; padding-top: 16px; }
  h3 { font-size: 12px; margin: 14px 0 6px; color: #374151; }
  .muted { color: #6b7280; font-weight: 400; }
  .cards { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0; }
  .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; min-width: 150px; flex: 1; }
  .label { color: #6b7280; font-size: 11px; }
  .value { font-size: 16px; font-weight: 600; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid #f3f4f6; }
  th { color: #6b7280; font-weight: 600; font-size: 11px; }
  .n { text-align: right; font-variant-numeric: tabular-nums; }
  .kv td:nth-child(odd) { color: #6b7280; }
  .good { color: #047857; }
  footer { margin-top: 28px; color: #9ca3af; font-size: 10px; }
  section { page-break-inside: avoid; }
</style></head>
<body>
  <h1>Loan report</h1>
  <div class="muted">As of ${e(formatDate(asOf))} · ${activeLoans.length} active loan${activeLoans.length === 1 ? '' : 's'}</div>
  <div class="cards">
    ${card('Outstanding', money(report.totals.outstanding))}
    ${card('Monthly EMIs', money(portfolio?.monthlyEmiCommitment ?? 0))}
    ${card('Total paid', money(report.totals.paid))}
    ${card('Interest paid', money(report.totals.interestPaid))}
    ${card('Interest saved (est.)', `<span class="good">${money(report.totals.interestSaved)}</span>`)}
    ${card('Debt-free by', portfolio?.debtFreeDate ? e(formatDate(portfolio.debtFreeDate)) : '—')}
  </div>
  <h2>Last 12 months</h2>
  <table>
    <tr><th>Month</th><th class="n">EMIs</th><th class="n">Prepaid</th><th class="n">Charges</th><th class="n">Total</th></tr>
    ${report.months
      .map((m) => `<tr><td>${e(formatMonth(`${m.month}-01`))}</td><td class="n">${money(m.emi)}</td><td class="n">${money(m.prepaid)}</td><td class="n">${money(m.charges)}</td><td class="n">${money(m.total)}</td></tr>`)
      .join('')}
  </table>
  ${loanSections}
  <footer>Generated by Payoff. Interest figures marked “est.” are projections assuming on-time EMIs; your lender's statement is authoritative.</footer>
</body></html>`;
}
