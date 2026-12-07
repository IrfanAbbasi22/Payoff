import type { PrepaymentImpact, PrepayStrategy } from '@/types/domain';
import { formatDate, formatINR } from '@/utils/format';
import { Card } from '@/components/ui';

/** "Now vs reduce EMI vs reduce tenure" comparison, shared by the simulator and the prepayment form. */
export function ImpactTable({ impact, highlight }: { impact: PrepaymentImpact; highlight?: PrepayStrategy }) {
  const { before, reduceEmi: e, reduceTenure: t } = impact;
  const money = (p: number) => formatINR(p, { decimals: 'never' });
  const month = (d: string | null) => (d ? formatDate(d, 'MMM yy') : '—');
  const rows: [string, string, string, string][] = [
    ['Outstanding', money(before.outstanding), money(e.outstandingAfter), money(t.outstandingAfter)],
    ['Monthly EMI', formatINR(before.emi), formatINR(e.emi), formatINR(t.emi)],
    ['EMIs left', String(before.remainingInstallments), String(e.remainingInstallments), String(t.remainingInstallments)],
    ['Last EMI on', month(before.closeDate), month(e.closeDate), month(t.closeDate)],
    ['Interest left', money(before.interestRemaining), money(e.interestRemaining), money(t.interestRemaining)],
    ['Interest saved', '—', money(e.interestSaved), money(t.interestSaved)],
  ];
  if (impact.fee > 0) rows.push(['Net of charges', '—', money(impact.netBenefit.reduceEmi), money(impact.netBenefit.reduceTenure)]);
  const col = highlight === 'reduce_emi' ? 2 : highlight === 'reduce_tenure' ? 3 : -1;
  const cellColor = (row: string, i: number, cell: string) =>
    i === 0 ? 'var(--textMuted)' : row.startsWith('Interest saved') && cell !== '—' ? 'var(--success)' : 'var(--text)';
  return (
    <Card padded={false}>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '0.75rem' }}>
          <thead>
            <tr>
              {['', 'Now', 'Reduce EMI', 'Reduce tenure'].map((h, i) => (
                <th key={i} scope="col" className={i === 0 ? 'left' : undefined} style={{ color: i === col ? 'var(--primary)' : undefined, paddingLeft: i === 0 ? 12 : undefined }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                {r.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="left" style={{ fontWeight: 400, color: 'var(--textMuted)', paddingLeft: 12, borderTop: '1px solid var(--border)' }}>
                      {cell}
                    </th>
                  ) : (
                    <td key={i} style={{ color: cellColor(r[0], i, cell), fontWeight: i === col ? 600 : undefined, paddingRight: i === 3 ? 12 : undefined }}>
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
