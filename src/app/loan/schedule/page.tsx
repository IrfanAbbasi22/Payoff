'use client';

import { useState } from 'react';

import type { ScheduleRow } from '@/types/domain';
import { formatDate, formatINR } from '@/utils/format';
import { to } from '@/config/routes';
import { useParam } from '@/hooks/useNav';
import { Page } from '@/components/layout/Page';
import { useLoanState } from '@/hooks/useAppStore';
import { Card, EmptyState, Segmented, StatusBadge } from '@/components/ui';

const COLS = [
  { key: 'seq', label: '#' },
  { key: 'due', label: 'Due date' },
  { key: 'opening', label: 'Opening' },
  { key: 'emi', label: 'EMI' },
  { key: 'interest', label: 'Interest' },
  { key: 'principal', label: 'Principal' },
  { key: 'prepaid', label: 'Prepaid' },
  { key: 'closing', label: 'Closing' },
  { key: 'paid', label: 'Paid' },
  { key: 'status', label: 'Status' },
] as const;

type ColKey = (typeof COLS)[number]['key'];
const LEFT = new Set<ColKey>(['seq', 'due', 'status']);

function cell(r: ScheduleRow, key: ColKey): string {
  switch (key) {
    case 'seq':
      return String(r.number);
    case 'due':
      return formatDate(r.dueDate);
    case 'opening':
      return formatINR(r.opening, { decimals: 'never' });
    case 'emi':
      return formatINR(r.emi);
    case 'interest':
      return formatINR(r.interest);
    case 'principal':
      return formatINR(r.principal);
    case 'prepaid':
      return r.prepaid ? formatINR(r.prepaid) : r.adjustment ? `adj ${formatINR(r.adjustment, { signed: true })}` : '—';
    case 'closing':
      return formatINR(r.closing, { decimals: 'never' });
    case 'paid':
      return r.paidAmount ? formatINR(r.paidAmount) : '—';
    default:
      return '';
  }
}

export default function ScheduleScreen() {
  const id = useParam('id');
  const state = useLoanState(id);
  const [view, setView] = useState<'all' | 'remaining'>('all');
  if (!state) {
    return (
      <Page title="Repayment schedule" back={to.loans}>
        <EmptyState icon="alert-circle" title="Loan not found" />
      </Page>
    );
  }
  const rows = view === 'all' ? state.snapshot.schedule : state.snapshot.schedule.filter((r) => r.status !== 'paid');
  return (
    <Page title="Repayment schedule" back={to.loan(state.loan.id)}>
      <Segmented
        label="Rows"
        value={view}
        onChange={setView}
        options={[
          { value: 'all', label: `All (${state.snapshot.schedule.length})` },
          { value: 'remaining', label: `Unpaid (${state.snapshot.remainingInstallments})` },
        ]}
      />
      <Card padded={false}>
        <div className="table-wrap">
          <table className="table">
            <caption className="t t-caption" style={{ textAlign: 'left', padding: '10px 12px 0', color: 'var(--textMuted)' }}>
              {state.loan.name}
            </caption>
            <thead>
              <tr>
                {COLS.map((col) => (
                  <th key={col.key} scope="col" className={LEFT.has(col.key) ? 'left' : undefined}>
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.seq} className={r.pastDue ? 'past-due' : undefined}>
                  {COLS.map((col) =>
                    col.key === 'status' ? (
                      <td key={col.key} className="left">
                        <StatusBadge status={r.status} pastDue={r.pastDue} />
                      </td>
                    ) : (
                      <td key={col.key} className={LEFT.has(col.key) ? 'left' : undefined}>
                        {cell(r, col.key)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </Page>
  );
}
