import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { ISODate, ScheduleRow } from '../../domain/types';
import { addMonthsClamped, daysInMonth, fromParts, parts } from '../../engine/dates';
import { InstallmentItem } from '../../features/InstallmentItem';
import { formatDate, formatINR, formatMonth } from '../../lib/format';
import { useAppStore } from '../../stores/appStore';
import { Card, Divider, EmptyState, Icon, KeyValue, Row, ScrollPage, SectionHeader, Segmented, Stack, Text, radius, space, statusColor, useColors } from '../../ui';

interface Entry {
  loanId: string;
  loanName: string;
  row: ScheduleRow;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarScreen() {
  const c = useColors();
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
  const cells: (ISODate | null)[] = [...Array(firstWeekday).fill(null), ...Array.from({ length: dim }, (_, i) => fromParts(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);

  const shift = (n: number) => {
    const next = addMonthsClamped(month, n, 1);
    setMonth(next);
    setSelected(next.slice(0, 7) === asOf.slice(0, 7) ? asOf : next);
  };
  const dayEntries = byDate.get(selected) ?? [];

  return (
    <ScrollPage>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'calendar', label: 'Calendar' },
          { value: 'list', label: 'List' },
        ]}
      />
      <Row justify="space-between">
        <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Previous month">
          <Icon name="chevron-back" color="primary" />
        </Pressable>
        <Pressable
          onPress={() => {
            setMonth(`${asOf.slice(0, 7)}-01` as ISODate);
            setSelected(asOf);
          }}
          accessibilityRole="button"
          accessibilityHint="Jump to the current month"
        >
          <Text variant="heading">{formatMonth(month)}</Text>
        </Pressable>
        <Pressable onPress={() => shift(1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Next month">
          <Icon name="chevron-forward" color="primary" />
        </Pressable>
      </Row>

      <Card>
        <KeyValue label="EMI commitment this month" value={formatINR(totals.total)} />
        <KeyValue label="Paid" value={formatINR(totals.paid)} valueColor="success" />
        <KeyValue label="Remaining" value={formatINR(totals.remaining)} valueColor={totals.remaining > 0 ? 'text' : 'success'} />
      </Card>

      {view === 'calendar' ? (
        <>
          <Card padded={false} style={{ padding: space.sm }}>
            <View style={styles.week}>
              {WEEKDAYS.map((d) => (
                <Text key={d} variant="caption" color="textFaint" align="center" style={styles.cellW}>
                  {d}
                </Text>
              ))}
            </View>
            {Array.from({ length: cells.length / 7 }, (_, w) => (
              <View key={w} style={styles.week}>
                {cells.slice(w * 7, w * 7 + 7).map((date, i) => {
                  if (!date) return <View key={i} style={[styles.cellW, styles.cell]} />;
                  const entries = byDate.get(date) ?? [];
                  const isSelected = date === selected;
                  const isToday = date === asOf;
                  return (
                    <Pressable
                      key={date}
                      onPress={() => setSelected(date)}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDate(date)}${entries.length ? `, ${entries.length} EMI${entries.length > 1 ? 's' : ''}` : ''}`}
                      style={[
                        styles.cellW,
                        styles.cell,
                        isSelected && { backgroundColor: c.primary },
                        !isSelected && isToday && { borderWidth: 1.5, borderColor: c.primary },
                      ]}
                    >
                      <Text variant="label" style={{ color: isSelected ? c.onPrimary : c.text, fontWeight: isToday ? '700' : '500' }}>
                        {parts(date).d}
                      </Text>
                      <View style={styles.dots}>
                        {entries.slice(0, 3).map((e) => (
                          <View key={e.loanId} style={[styles.dot, { backgroundColor: isSelected ? c.onPrimary : statusColor(e.row.status, c) }]} />
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <Row gap={space.md} justify="center" wrap style={{ paddingTop: space.sm }}>
              {(['paid', 'pending', 'partial', 'overdue'] as const).map((s) => (
                <Row key={s} gap={4}>
                  <View style={[styles.dot, { backgroundColor: statusColor(s, c) }]} />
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
                  <View key={e.loanId}>
                    {i > 0 ? <Divider /> : null}
                    <InstallmentItem loanId={e.loanId} loanName={e.loanName} row={e.row} asOf={asOf} />
                  </View>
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
        <EmptyState icon="calendar-outline" title="No EMIs this month" />
      ) : (
        all.map(([date, entries]) => (
          <Stack key={date} gap={space.xs}>
            <SectionHeader title={formatDate(date, 'EEE, dd MMM')} />
            <Card>
              {entries.map((e, i) => (
                <View key={e.loanId}>
                  {i > 0 ? <Divider /> : null}
                  <InstallmentItem loanId={e.loanId} loanName={e.loanName} row={e.row} asOf={asOf} />
                </View>
              ))}
            </Card>
          </Stack>
        ))
      )}
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row' },
  cellW: { width: `${100 / 7}%` },
  cell: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, gap: 3 },
  dots: { flexDirection: 'row', gap: 2, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
