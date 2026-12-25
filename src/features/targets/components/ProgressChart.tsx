'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import type { ISODate } from '@/types/domain';
import type { TargetPeriod, TargetSummary } from '@/types/targets';
import { formatDate, formatINR, formatINRCompact } from '@/utils/format';
import { LegendItem, Row, Stack, Text, useColors } from '@/components/ui';

const H = 200;
const PAD = { top: 12, right: 60, bottom: 24, left: 44 };

interface Point {
  seq: number;
  date: ISODate;
  planned: number;
  /** Null after today: no actual line into the future. */
  saved: number | null;
}

/** Planned running total and money saved, per period. Extras count on the date they were paid. */
export function chartPoints(s: TargetSummary, asOf: ISODate): Point[] {
  const extras = [...s.extras].sort((a, b) => (a.paidOn < b.paidOn ? -1 : 1));
  let plannedRunning = 0;
  let periodsSaved = 0;
  return s.periods.map((p: TargetPeriod) => {
    if (p.status !== 'missed' && p.status !== 'skipped') plannedRunning += p.planned;
    periodsSaved += p.actual;
    const extra = extras.filter((e) => e.paidOn <= p.dueDate).reduce((sum, e) => sum + e.amount, 0);
    const known = p.dueDate <= asOf || p.status !== 'pending';
    return { seq: p.seq, date: p.dueDate, planned: plannedRunning, saved: known ? periodsSaved + extra : null };
  });
}

/** A rounded top for the y axis: 1, 2 or 5 times a power of ten. */
function niceMax(v: number): number {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].map((m) => m * p).find((m) => m >= v) ?? 10 * p);
}

/**
 * Planned against actual, as running totals on one axis: the plan as a dashed
 * line, money saved as a solid one. Hover, or focus and use the arrow keys, to
 * read a period. The schedule table below is the same data as a table.
 */
export function ProgressChart({ s, asOf }: { s: TargetSummary; asOf: ISODate }) {
  const c = useColors();
  const points = chartPoints(s, asOf);
  const [active, setActive] = useState<number | null>(null);
  // Drawn at the width it is shown at, so the 11px labels stay 11px on a phone and on a desktop.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(360);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(260, Math.round(entry!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (points.length < 2) return null;

  const max = niceMax(Math.max(...points.map((p) => Math.max(p.planned, p.saved ?? 0))));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / (points.length - 1)) * plotW;
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const path = (vals: (number | null)[]) =>
    vals
      .map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
      .filter(Boolean)
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt}`)
      .join(' ');
  const savedVals = points.map((p) => p.saved);
  const lastSaved = savedVals.reduce<number>((last, v, i) => (v === null ? last : i), -1);
  const planned = c.chart[1]!;
  const saved = c.chart[0]!;
  const ticks = [0, max / 2, max];

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setActive(Math.max(0, Math.min(points.length - 1, Math.round(((px - PAD.left) / plotW) * (points.length - 1)))));
  };
  const keys = (e: KeyboardEvent<SVGSVGElement>) => {
    const at = active ?? lastSaved;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActive(Math.max(0, Math.min(points.length - 1, at + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if (e.key === 'Escape') setActive(null);
  };
  const a = active === null ? null : points[active]!;
  const tipLeft = active === null ? 0 : (x(active) / W) * 100;

  return (
    <Stack gap={8}>
      <Row gap={16} wrap>
        <LegendItem color={saved} label="Saved" />
        <LegendItem color={planned} label="Planned, dashed" />
      </Row>
      <div ref={box} style={{ position: 'relative' }}>
        <svg
          className="target-chart"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Running totals: ${formatINR(s.saved)} saved, ${formatINR(s.plannedToDate)} planned by today, ${formatINR(s.total)} by the end. Use the arrow keys to read each deposit.`}
          tabIndex={0}
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={() => setActive(null)}
          onKeyDown={keys}
          onBlur={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end">
                {formatINRCompact(t)}
              </text>
            </g>
          ))}
          <text x={PAD.left} y={H - 6} textAnchor="start">
            {formatDate(points[0]!.date, 'MMM yyyy')}
          </text>
          <text x={W - PAD.right} y={H - 6} textAnchor="end">
            {formatDate(points[points.length - 1]!.date, 'MMM yyyy')}
          </text>
          <path d={path(points.map((p) => p.planned))} fill="none" stroke={planned} strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />
          {lastSaved >= 0 ? <path d={path(savedVals)} fill="none" stroke={saved} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" /> : null}
          {/* Direct labels at the line ends, in text ink beside the coloured mark. */}
          <text x={W - PAD.right + 6} y={y(points[points.length - 1]!.planned) + 4}>
            Planned
          </text>
          {lastSaved >= 0 ? (
            <>
              <circle cx={x(lastSaved)} cy={y(savedVals[lastSaved]!)} r={4} fill={saved} stroke="var(--surface)" strokeWidth={2} />
              {lastSaved < points.length - 1 ? (
                <text x={x(lastSaved) + 8} y={y(savedVals[lastSaved]!) - 8}>
                  Saved
                </text>
              ) : null}
            </>
          ) : null}
          {a && active !== null ? (
            <g>
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--textFaint)" strokeWidth={1} />
              <circle cx={x(active)} cy={y(a.planned)} r={4} fill={planned} stroke="var(--surface)" strokeWidth={2} />
              {a.saved !== null ? <circle cx={x(active)} cy={y(a.saved)} r={4} fill={saved} stroke="var(--surface)" strokeWidth={2} /> : null}
            </g>
          ) : null}
        </svg>
        {a ? (
          <div
            className="card card-padded"
            role="status"
            style={{
              position: 'absolute',
              top: 0,
              left: `${tipLeft}%`,
              transform: `translateX(${tipLeft > 60 ? '-105%' : '5%'})`,
              padding: '8px 10px',
              pointerEvents: 'none',
              minWidth: 150,
              boxShadow: '0 4px 16px rgba(10, 22, 40, 0.15)',
            }}
          >
            <Text variant="caption" color="textMuted">{`Deposit ${a.seq}, ${formatDate(a.date, 'd MMM yyyy')}`}</Text>
            <Row justify="space-between" gap={12}>
              <Text variant="caption">Saved</Text>
              <Text variant="caption" numeric>
                {a.saved === null ? 'Not yet' : formatINR(a.saved)}
              </Text>
            </Row>
            <Row justify="space-between" gap={12}>
              <Text variant="caption">Planned</Text>
              <Text variant="caption" numeric>
                {formatINR(a.planned)}
              </Text>
            </Row>
          </div>
        ) : null}
      </div>
    </Stack>
  );
}
