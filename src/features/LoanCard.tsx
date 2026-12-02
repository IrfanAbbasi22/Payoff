import { router } from 'expo-router';
import { Pressable } from 'react-native';

import type { ISODate } from '../domain/types';
import { formatDate, formatINR, formatMonths, relativeDue } from '../lib/format';
import type { LoanState } from '../services';
import { Badge, Card, ProgressBar, Row, Stack, Text, space, useColors } from '../ui';

const CATEGORY: Record<string, string> = {
  personal: 'Personal loan',
  credit_card: 'Credit card',
  consumer: 'Consumer loan',
  other: 'Loan',
};

export function categoryLabel(category: string): string {
  return CATEGORY[category] ?? 'Loan';
}

export function repaidShare(state: LoanState): number {
  const { principalRepaid } = state.snapshot.totals;
  const total = principalRepaid + state.snapshot.outstanding;
  return total > 0 ? principalRepaid / total : 0;
}

export function LoanCard({ state, asOf }: { state: LoanState; asOf: ISODate }) {
  const c = useColors();
  const { loan, snapshot } = state;
  const next = snapshot.schedule.find((r) => r.status !== 'paid');
  const share = repaidShare(state);
  return (
    <Pressable
      onPress={() => router.push(`/loan/${loan.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${loan.name}, ${formatINR(snapshot.outstanding)} outstanding`}
      style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}
    >
      <Card>
        <Stack gap={space.md}>
          <Row justify="space-between" align="flex-start">
            <Stack gap={2} style={{ flex: 1 }}>
              <Text variant="heading" numberOfLines={1}>
                {loan.name}
              </Text>
              <Text variant="caption" color="textMuted" numberOfLines={1}>
                {loan.lender} · {categoryLabel(loan.category)}
              </Text>
            </Stack>
            {loan.status === 'closed' ? (
              <Badge label="Closed" fg="success" bg="successSoft" />
            ) : loan.status === 'archived' ? (
              <Badge label="Archived" />
            ) : next?.pastDue ? (
              <Badge label="Overdue" fg="danger" bg="dangerSoft" />
            ) : null}
          </Row>
          <Row justify="space-between" align="flex-end">
            <Stack gap={2}>
              <Text variant="caption" color="textMuted">
                Outstanding
              </Text>
              <Text variant="title" numeric>
                {formatINR(snapshot.outstanding, { decimals: 'never' })}
              </Text>
            </Stack>
            <Stack gap={2} style={{ alignItems: 'flex-end' }}>
              <Text variant="caption" color="textMuted">
                EMI
              </Text>
              <Text variant="bodyStrong" numeric>
                {formatINR(snapshot.currentEmi || loan.emi)}
              </Text>
            </Stack>
          </Row>
          <ProgressBar value={share} color={c.primary} />
          <Row justify="space-between">
            <Text variant="caption" color="textMuted">
              {Math.round(share * 100)}% repaid · {formatMonths(snapshot.remainingInstallments)} left
            </Text>
            {next && loan.status === 'active' ? (
              <Text variant="caption" color={next.pastDue ? 'danger' : 'textMuted'}>
                {next.pastDue ? relativeDue(next.dueDate, asOf) : `Next ${formatDate(next.dueDate, 'dd MMM')}`}
              </Text>
            ) : null}
          </Row>
        </Stack>
      </Card>
    </Pressable>
  );
}

