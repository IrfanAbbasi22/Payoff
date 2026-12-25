'use client';

import type { CSSProperties } from 'react';

import type { TargetFrequency, TargetPeriod } from '@/types/targets';

/** The class for a period's dot: the EMI strip's cells plus a few states of its own. */
function cellState(p: TargetPeriod, next: TargetPeriod | undefined): string {
  if (p.status === 'paid') return 'paid';
  if (p.status === 'partial') return 'partial';
  if (p.status === 'missed') return 'overdue';
  if (p.status === 'skipped') return 'skipped';
  if (p.pastDue) return 'late';
  return p === next ? 'next' : 'upcoming';
}

export function dotsLabel(periods: readonly TargetPeriod[]): string {
  const paid = periods.filter((p) => p.status === 'paid').length;
  const missed = periods.filter((p) => p.status === 'missed').length;
  const late = periods.filter((p) => p.pastDue).length;
  return [`${paid} of ${periods.length} deposits paid`, missed ? `${missed} missed` : '', late ? `${late} overdue` : ''].filter(Boolean).join(', ');
}

/**
 * Every deposit as a dot, like the loan EMIs: filled once paid, half for part
 * paid, a ring for the next one, faded for later ones, a red diamond when
 * missed and a red ring when overdue. Wraps by the year.
 */
export function DepositDots({ periods, frequency }: { periods: readonly TargetPeriod[]; frequency: TargetFrequency }) {
  const next = periods.find((p) => p.status === 'pending');
  const cols = Math.min(periods.length, frequency === 'weekly' ? 26 : 12);
  return (
    <div className={`emi-strip${periods.length > 30 ? ' dense' : ''}`} role="img" aria-label={dotsLabel(periods)} style={{ '--cols': cols } as CSSProperties}>
      {periods.map((p) => (
        <span key={p.seq} className={`emi-cell ${cellState(p, next)}`} />
      ))}
    </div>
  );
}

/** What the dots mean, for the detail page. */
export function DotsLegend() {
  const items: [string, string][] = [
    ['paid', 'Paid'],
    ['partial', 'Part paid'],
    ['next', 'Next'],
    ['late', 'Overdue'],
    ['overdue', 'Missed'],
    ['skipped', 'Skipped'],
  ];
  return (
    <div className="dots-legend" aria-hidden="true">
      {items.map(([cls, label]) => (
        <span key={cls} className="t t-caption" style={{ color: 'var(--textMuted)' }}>
          <span className={`emi-cell ${cls}`} style={{ '--cell-paid': 'var(--primary)', '--cell-track': 'var(--control)' } as CSSProperties} />
          {label}
        </span>
      ))}
    </div>
  );
}
