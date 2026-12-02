import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';

import type { ScheduleRow } from '../../../domain/types';
import { formatDate, formatINR } from '../../../lib/format';
import { useLoanState } from '../../../stores/appStore';
import { EmptyState, Segmented, StatusBadge, Text, space, useColors } from '../../../ui';

const COLS = [
  { key: 'seq', label: '#', width: 36 },
  { key: 'due', label: 'Due date', width: 100 },
  { key: 'opening', label: 'Opening', width: 104 },
  { key: 'emi', label: 'EMI', width: 92 },
  { key: 'interest', label: 'Interest', width: 88 },
  { key: 'principal', label: 'Principal', width: 92 },
  { key: 'prepaid', label: 'Prepaid', width: 88 },
  { key: 'closing', label: 'Closing', width: 104 },
  { key: 'paid', label: 'Paid', width: 92 },
  { key: 'status', label: 'Status', width: 120 },
] as const;

export default function ScheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLoanState(id);
  const c = useColors();
  const [view, setView] = useState<'all' | 'remaining'>('all');
  if (!state) return <EmptyState icon="alert-circle-outline" title="Loan not found" />;
  const rows = view === 'all' ? state.snapshot.schedule : state.snapshot.schedule.filter((r) => r.status !== 'paid');
  const cell = (r: ScheduleRow, key: (typeof COLS)[number]['key']) => {
    switch (key) {
      case 'seq':
        return String(r.seq);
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
  };
  const width = COLS.reduce((s, col) => s + col.width, 0) + space.lg * 2;
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ padding: space.lg, paddingBottom: space.sm }}>
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'all', label: `All (${state.snapshot.schedule.length})` },
            { value: 'remaining', label: `Unpaid (${state.snapshot.remainingInstallments})` },
          ]}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
        <View style={{ width, height: '100%' }}>
          <View style={[styles.row, styles.header, { borderBottomColor: c.border }]}>
            {COLS.map((col) => (
              <Text key={col.key} variant="caption" color="textMuted" style={{ width: col.width, fontWeight: '600' }} align={col.key === 'seq' || col.key === 'due' || col.key === 'status' ? 'left' : 'right'}>
                {col.label}
              </Text>
            ))}
          </View>
          <FlatList
            data={rows}
            style={{ flex: 1 }}
            keyExtractor={(r) => String(r.seq)}
            contentContainerStyle={{ paddingBottom: 48 }}
            renderItem={({ item }) => (
              <View style={[styles.row, { borderBottomColor: c.border, backgroundColor: item.pastDue ? c.dangerSoft : 'transparent' }]}>
                {COLS.map((col) =>
                  col.key === 'status' ? (
                    <View key={col.key} style={{ width: col.width, paddingLeft: space.sm }}>
                      <StatusBadge status={item.status} pastDue={item.pastDue} />
                    </View>
                  ) : (
                    <Text
                      key={col.key}
                      variant="caption"
                      numeric
                      style={{ width: col.width }}
                      align={col.key === 'seq' || col.key === 'due' ? 'left' : 'right'}
                    >
                      {cell(item, col.key)}
                    </Text>
                  ),
                )}
              </View>
            )}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  header: { paddingVertical: 8 },
});
