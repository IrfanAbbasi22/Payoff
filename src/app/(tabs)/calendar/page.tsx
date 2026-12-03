'use client';

import { useMemo, useState } from 'react';

import type { ISODate, ScheduleRow } from '@/types/domain';
import { addMonthsClamped, daysInMonth, fromParts, parts } from '@/lib/engine/dates';
import { InstallmentItem } from '@/features/loans/components/InstallmentItem';
import { formatDate, formatINR, formatMonth } from '@/utils/format';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { Card, Divider, EmptyState, Icon, KeyValue, Row, SectionHeader, Segmented, Stack, Text, space, statusColor } from '@/components/ui';

interface Entry {
  loanId: string;
  loanName: string;
  row: ScheduleRow;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarScreen() {
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const [month, setMonth] = useState<ISODate>(`${asOf.slice(0, 7)}-01` as ISODate);
  const [selected, setSelected] = useState<ISODate>(asOf);
  const [view, setView] = useState<'calendar' | 'list'>('calendar');

  const { y, m } = parts(month);
  const byDate = useMemo(() => {
    const map = new Map<string, Entry[]>();
    const prefix = month.slice(0, 7);
    for (const l of loans) {
      if (l.loan.status === 'archived') continue;
      for (const row of l.snapshot.schedule) {
        if (row.dueDate.slice(0, 7) !== prefix) continue;
        map.set(row.dueDate, [...(map.get(row.dueDate) ?? []), { loanId: l.loan.id, loanName: l.loan.name, row }]);
      }
    }
    return map;
  }, [loans, month]);

  const all = [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  const flat = all.flatMap(([, e]) => e);
  const totals = {
    total: flat.reduce((s, e) => s + e.row.emi, 0),
    paid: flat.reduce((s, e) => s + Math.min(e.row.paidAmount, e.row.emi), 0),
    remaining: flat.reduce((s, e) => s + e.row.dueAmount, 0),
  };

  // Monday-first grid.
  const firstWeekday = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const dim = daysInMonth(y, m);
  const cells: (ISODate | null)[] = [...Array<null>(firstWeekday).fill(null), ...Array.from({ length: dim }, (_, i) => fromParts(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);

  const shift = (n: number) => {
    const next = addMonthsClamped(month, n, 1);
    setMonth(next);
    setSelected(next.slice(0, 7) === asOf.slice(0, 7) ? asOf : next);
  };
  const dayEntries = byDate.get(selected) ?? [];

  return (
    <Page title="Calendar" large sync>
      <Segmented
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: 'calendar', label: 'Calendar' },
          { value: 'list', label: 'List' },
        ]}
      />
      <Row justify="space-between">
        <button type="button" className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month">
          <Icon name="chevron-back" />
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ color: 'var(--text)' }}
          onClick={() => {
            setMonth(`${asOf.slice(0, 7)}-01` as ISODate);
            setSelected(asOf);
          }}
          title="Jump to the current month"
        >
          <Text variant="heading" as="h2">
            {formatMonth(month)}
          </Text>
        </button>
        <button type="button" className="icon-btn" onClick={() => shift(1)} aria-label="Next month">
          <Icon name="chevron-forward" />
        </button>
      </Row>

      <Card>
        <KeyValue label="EMI commitment this month" value={formatINR(totals.total)} />
        <KeyValue label="Paid" value={formatINR(totals.paid)} valueColor="success" />
        <KeyValue label="Remaining" value={formatINR(totals.remaining)} valueColor={totals.remaining > 0 ? 'text' : 'success'} />
      </Card>

      {view === 'calendar' ? (
        <>
          <Card padded={false} style={{ padding: space.sm }}>
            <div className="cal-grid" role="grid" aria-label={formatMonth(month)}>
              {WEEKDAYS.map((d) => (
                <Text key={d} variant="caption" color="textFaint" align="center" style={{ padding: '4px 0' }}>
                  {d}
                </Text>
              ))}
              {cells.map((date, i) => {
                if (!date) return <span key={`blank-${i}`} />;
                const entries = byDate.get(date) ?? [];
                const isSelected = date === selected;
                const isToday = date === asOf;
                return (
                  <button
                    key={date}
                    type="button"
                    className={`cal-cell${isSelected ? ' selected' : ''}${isToday ? ' today' : ''}`}
                    onClick={() => setSelected(date)}
                    aria-pressed={isSelected}
                    aria-label={`${formatDate(date)}${entries.length ? `, ${entries.length} EMI${entries.length > 1 ? 's' : ''}` : ''}`}
                  >
                    {parts(date).d}
                    <span className="cal-dots">
                      {entries.slice(0, 3).map((e) => (
                        <span key={e.loanId} style={{ background: isSelected ? 'var(--onPrimary)' : statusColor(e.row.status) }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <Row gap={space.md} justify="center" wrap style={{ paddingTop: space.sm }}>
              {(['paid', 'pending', 'partial', 'overdue'] as const).map((s) => (
                <Row key={s} gap={4}>
                  <span className="dot" style={{ width: 6, height: 6, background: statusColor(s) }} />
                  <Text variant="caption" color="textMuted">
                    {s[0]!.toUpperCase() + s.slice(1)}
                  </Text>
                </Row>
              ))}
            </Row>
          </Card>

          <SectionHeader title={formatDate(selected, 'EEEE, dd MMM')} />
          {dayEntries.length === 0 ? (
            <Text color="textMuted">No EMIs due on this day.</Text>
          ) : (
            <Card>
              <Stack gap={0}>
                {dayEntries.map((e, i) => (
                  <div key={e.loanId}>
                    {i > 0 ? <Divider /> : null}
                    <InstallmentItem loanId={e.loanId} loanName={e.loanName} row={e.row} asOf={asOf} />
                  </div>
                ))}
                <Divider />
                <Row justify="space-between" style={{ paddingTop: space.sm }}>
                  <Text variant="label" color="textMuted">
                    Total due this day
                  </Text>
                  <Text variant="bodyStrong" numeric>
                    {formatINR(dayEntries.reduce((s, e) => s + e.row.dueAmount, 0))}
                  </Text>
                </Row>
              </Stack>
            </Card>
          )}
        </>
      ) : all.length === 0 ? (
        <EmptyState icon="calendar" title="No EMIs this month" />
      ) : (
        all.map(([date, entries]) => (
          <Stack key={date} gap={space.xs}>
            <SectionHeader title={formatDate(date, 'EEE, dd MMM')} />
            <Card>
              {entries.map((e, i) => (
                <div key={e.loanId}>
                  {i > 0 ? <Divider /> : null}
                  <InstallmentItem loanId={e.loanId} loanName={e.loanName} row={e.row} asOf={asOf} />
                </div>
              ))}
            </Card>
          </Stack>
        ))
      )}
    </Page>
  );
}
