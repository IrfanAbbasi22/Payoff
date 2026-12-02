import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { ISODate, ScheduleRow } from '../domain/types';
import { formatDate, formatINR, relativeDue } from '../lib/format';
import { Button, Row, StatusBadge, Text, space, statusColor, useColors } from '../ui';

/** One EMI with its status and a Pay action, used on the dashboard, calendar and loan details. */
export function InstallmentItem({ loanId, loanName, row, asOf, showLoan = true }: {
  loanId: string;
  loanName: string;
  row: ScheduleRow;
  asOf: ISODate;
  showLoan?: boolean;
}) {
  const c = useColors();
  const unpaid = row.status !== 'paid';
  return (
    <View style={styles.item}>
      <View style={[styles.bar, { backgroundColor: statusColor(row.status, c) }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {showLoan ? `${loanName} · EMI ${row.seq}` : `EMI ${row.seq}`}
        </Text>
        <Text variant="caption" color={row.pastDue ? 'danger' : 'textMuted'}>
          {formatDate(row.dueDate)} · {unpaid ? relativeDue(row.dueDate, asOf) : 'Paid'}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text variant="bodyStrong" numeric>
          {formatINR(unpaid ? row.dueAmount : row.emi)}
        </Text>
        <StatusBadge status={row.status} pastDue={row.pastDue} />
      </View>
      {unpaid ? (
        <Button
          title="Pay"
          size="sm"
          variant="secondary"
          accessibilityLabel={`Record payment for ${loanName} EMI ${row.seq}`}
          onPress={() => router.push({ pathname: '/payment/new', params: { loanId, seq: String(row.seq) } })}
        />
      ) : null}
    </View>
  );
}

export function InstallmentGroup({ children }: { children: React.ReactNode }) {
  return <View style={{ gap: space.xs }}>{children}</View>;
}

export function DueSummary({ label, amount }: { label: string; amount: number }) {
  return (
    <Row justify="space-between">
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <Text variant="bodyStrong" numeric>
        {formatINR(amount)}
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
});
