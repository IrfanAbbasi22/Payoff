'use client';

import type { TargetPeriod } from '@/types/targets';
import { formatDate, formatINR } from '@/utils/format';
import { periodStatusLabel } from '../utils/targets';

/** Above this many rows, off-screen rows skip layout and paint (CSS content-visibility) instead of a virtual list. */
export const LONG_SCHEDULE = 100;

/**
 * Every deposit: period, date, planned, paid, the running total saved and the
 * status. The header stays put while the table scrolls in its box. Tapping a
 * period's number opens it, to record or change what was paid. With `onPay`,
 * each deposit not yet recorded has a Mark paid button: the planned amount, today.
 */
export function ScheduleTable({ periods, onOpen, currentSeq, onPay, saving }: {
  periods: readonly TargetPeriod[];
  onOpen: (seq: number) => void;
  currentSeq?: number;
  onPay?: (seq: number) => void;
  /** Deposits whose Mark paid is still saving. */
  saving?: ReadonlySet<number>;
}) {
  return (
    <div className={`schedule-box${periods.length > LONG_SCHEDULE ? ' long' : ''}`} tabIndex={0} role="region" aria-label="Deposit schedule">
      <table className="table">
        <thead>
          <tr>
            <th className="left" scope="col">
              No.
            </th>
            <th className="left" scope="col">
              Due
            </th>
            <th scope="col">Planned</th>
            <th scope="col">Paid</th>
            <th scope="col">Paid so far</th>
            <th className="left" scope="col">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {periods.map((p) => (
            <tr key={p.seq} className={p.seq === currentSeq ? 'current' : undefined}>
              <td className="left">
                <button type="button" className="link-cell" onClick={() => onOpen(p.seq)} aria-label={`Deposit ${p.seq}, ${formatINR(p.planned)} due ${formatDate(p.dueDate)}: record or change`}>
                  {p.seq}
                </button>
              </td>
              <td className="left">{formatDate(p.dueDate, 'd MMM yy')}</td>
              <td>{formatINR(p.planned)}</td>
              <td>{p.actual > 0 ? formatINR(p.actual) : '–'}</td>
              <td>{formatINR(p.actualRunning)}</td>
              <td className="left">
                <span className="status-cell">
                  <span style={p.status === 'missed' || p.pastDue ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>{periodStatusLabel(p)}</span>
                  {onPay && p.status === 'pending' ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm pay-cell"
                      disabled={saving?.has(p.seq)}
                      onClick={() => onPay(p.seq)}
                      aria-label={`Mark deposit ${p.seq} paid: ${formatINR(p.planned)}, today`}
                    >
                      Mark paid
                    </button>
                  ) : null}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
