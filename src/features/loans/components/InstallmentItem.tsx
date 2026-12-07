import Link from 'next/link';

import type { ISODate, ScheduleRow } from '@/types/domain';
import { formatDate, formatINR, relativeDue } from '@/utils/format';
import { to } from '@/config/routes';
import { Row, StatusBadge, Text, color, type ColorKey } from '@/components/ui';

const STUB: Record<ScheduleRow['status'], { fg: ColorKey; bg: ColorKey }> = {
  paid: { fg: 'success', bg: 'successSoft' },
  partial: { fg: 'warning', bg: 'warningSoft' },
  pending: { fg: 'text', bg: 'surfaceAlt' },
  overdue: { fg: 'danger', bg: 'dangerSoft' },
};

/**
 * One EMI: a date stub like a receipt counterfoil, the loan, when it's due,
 * the amount and a Pay action. Used on the dashboard, calendar and loan pages.
 */
export function InstallmentItem({ loanId, loanName, row, asOf, showLoan = true }: {
  loanId: string;
  loanName: string;
  row: ScheduleRow;
  asOf: ISODate;
  showLoan?: boolean;
}) {
  const unpaid = row.status !== 'paid';
  const stub = STUB[row.pastDue && unpaid ? 'overdue' : row.status];
  const when = unpaid ? relativeDue(row.dueDate, asOf) : 'Paid';
  const subtitle = showLoan ? `EMI ${row.number}, ${when.charAt(0).toLowerCase()}${when.slice(1)}` : when;
  return (
    <Row gap={12} style={{ padding: '10px 0' }}>
      <div
        aria-hidden="true"
        className="emi-stub"
        style={{
          width: 46,
          flexShrink: 0,
          padding: '5px 0 6px',
          borderRadius: 10,
          textAlign: 'center',
          background: color(stub.bg),
          color: color(stub.fg),
        }}
      >
        <div style={{ fontSize: '1.1875rem', lineHeight: '1.25rem', fontWeight: 700, fontStretch: '115%' }}>{formatDate(row.dueDate, 'd')}</div>
        <div style={{ fontSize: '0.75rem', lineHeight: '0.875rem', fontWeight: 560 }}>{formatDate(row.dueDate, 'MMM')}</div>
      </div>
      {/* With large text, the amount and Pay wrap onto a second line instead of squeezing the words. */}
      <Row gap={10} wrap style={{ flex: 1, minWidth: 0, rowGap: 6 }}>
        <div className="stack" style={{ gap: 2, flex: '1 1 6.5rem', minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {showLoan ? loanName : `EMI ${row.number}`}
          </Text>
          <Text variant="caption" color={row.pastDue && unpaid ? 'danger' : 'textMuted'}>
            {subtitle}
            <span className="sr-only">{`, ${formatDate(row.dueDate)}`}</span>
          </Text>
        </div>
        <Row gap={10} style={{ marginLeft: 'auto' }}>
          <div className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text variant="bodyStrong" numeric>
              {formatINR(unpaid ? row.dueAmount : row.emi)}
            </Text>
            {row.status === 'paid' || row.status === 'partial' ? <StatusBadge status={row.status} pastDue={row.pastDue} /> : null}
          </div>
          {unpaid ? (
            <Link href={to.newPayment({ loanId, seq: row.seq })} className="btn btn-secondary btn-sm" aria-label={`Record payment for ${loanName} EMI ${row.number}`}>
              Pay
            </Link>
          ) : null}
        </Row>
      </Row>
    </Row>
  );
}
