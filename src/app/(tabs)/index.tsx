import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { InstallmentItem } from '../../features/InstallmentItem';
import { formatDate, formatINR, formatINRCompact, formatMonth, pluralize } from '../../lib/format';
import { useAppStore } from '../../stores/appStore';
import {
  Button,
  Callout,
  Card,
  Divider,
  Donut,
  EmptyState,
  Fab,
  KeyValue,
  LegendItem,
  ProgressBar,
  Row,
  ScrollPage,
  SectionHeader,
  StackedBar,
  StatCard,
  Stack,
  Text,
  space,
  useColors,
} from '../../ui';

export default function Dashboard() {
  const c = useColors();
  const loans = useAppStore((s) => s.loans);
  const p = useAppStore((s) => s.portfolio);
  const asOf = useAppStore((s) => s.asOf);
  const [slice, setSlice] = useState<string | null>(null);

  const active = useMemo(() => loans.filter((l) => l.loan.status === 'active'), [loans]);
  const projected = useMemo(() => {
    let interestRemaining = 0;
    for (const l of active) interestRemaining += l.snapshot.totals.interestRemaining;
    return { interestRemaining };
  }, [active]);

  if (!p || loans.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <EmptyState
          icon="wallet-outline"
          title="Track every loan in one place"
          body="Add a loan with its EMI, rate and tenure. Payoff builds the schedule, tracks each EMI and shows your path to debt-free."
          action={
            <Stack gap={space.sm} style={{ alignSelf: 'stretch', paddingHorizontal: space.xl }}>
              <Button title="Add your first loan" onPress={() => router.push('/loan/new')} />
              <Button title="Try the prepayment simulator" variant="ghost" onPress={() => router.push('/simulator')} />
            </Stack>
          }
        />
      </View>
    );
  }

  const m = p.thisMonth;
  const selected = p.distribution.find((d) => d.loanId === slice);
  const colorOf = (i: number) => c.chart[i % c.chart.length]!;

  return (
    <View style={{ flex: 1 }}>
      <ScrollPage>
        {/* Hero */}
        <Card style={{ backgroundColor: c.primarySoft, borderColor: c.primarySoft }}>
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              Total outstanding
            </Text>
            <Text variant="display" numeric>
              {formatINR(p.totalOutstanding, { decimals: 'never' })}
            </Text>
            <ProgressBar value={p.repaymentProgress} color={c.primary} track={c.surface} height={10} />
            <Text variant="label" color="textMuted">
              {Math.round(p.repaymentProgress * 100)}% of principal repaid
              {p.debtFreeDate ? ` · debt-free by ${formatMonth(p.debtFreeDate)}` : ''}
            </Text>
          </Stack>
        </Card>

        {p.overdue.length > 0 ? (
          <Callout tone="danger" title={`${pluralize(p.overdue.length, 'EMI')} overdue`}>
            <Stack gap={space.xs}>
              {p.overdue.slice(0, 3).map((o) => (
                <InstallmentItem key={`${o.loanId}-${o.row.seq}`} loanId={o.loanId} loanName={o.loanName} row={o.row} asOf={asOf} />
              ))}
            </Stack>
          </Callout>
        ) : null}

        {/* Summary cards */}
        <Row wrap gap={space.md}>
          <StatCard label="Monthly EMI" value={formatINR(p.monthlyEmiCommitment)} hint={pluralize(p.activeLoans, 'active loan')} />
          <StatCard label="Total repaid" value={formatINR(p.totalRepaid, { decimals: 'never' })} hint="EMIs + prepayments" />
          <StatCard label="Interest paid" value={formatINR(p.totalInterestPaid, { decimals: 'never' })} />
          <StatCard label="Prepaid" value={formatINR(p.totalPrepaid, { decimals: 'never' })} />
          <StatCard label="Interest saved" value={formatINR(p.totalInterestSaved, { decimals: 'never' })} tone="success" hint="Estimated, from prepayments" />
          <StatCard label="Upcoming" value={String(p.upcoming.length)} hint="Unpaid EMIs ahead" />
        </Row>

        {/* This month */}
        <SectionHeader title={`EMIs in ${formatMonth(asOf)}`} action="Calendar" onAction={() => router.push('/calendar')} />
        <Card>
          <Stack gap={space.md}>
            <Row justify="space-between">
              <Stack gap={2}>
                <Text variant="caption" color="textMuted">
                  Due this month
                </Text>
                <Text variant="title" numeric>
                  {formatINR(m.total)}
                </Text>
              </Stack>
              <Stack gap={2} style={{ alignItems: 'flex-end' }}>
                <Text variant="caption" color="textMuted">
                  Still to pay
                </Text>
                <Text variant="heading" numeric color={m.remaining > 0 ? 'text' : 'success'}>
                  {formatINR(m.remaining)}
                </Text>
              </Stack>
            </Row>
            <ProgressBar value={m.total > 0 ? m.paid / m.total : 0} color={c.success} />
            <Row gap={space.lg} wrap>
              <Count label="Paid" n={m.paidCount} color={c.success} />
              <Count label="Pending" n={m.pendingCount} color={c.info} />
              <Count label="Partial" n={m.partialCount} color={c.warning} />
              <Count label="Overdue" n={m.overdueCount} color={c.danger} />
            </Row>
          </Stack>
        </Card>

        {/* Upcoming */}
        {p.upcoming.length > 0 ? (
          <>
            <SectionHeader title="Upcoming payments" />
            <Card>
              {p.upcoming.slice(0, 5).map((u, i) => (
                <View key={`${u.loanId}-${u.row.seq}`}>
                  {i > 0 ? <Divider /> : null}
                  <InstallmentItem loanId={u.loanId} loanName={u.loanName} row={u.row} asOf={asOf} />
                </View>
              ))}
            </Card>
          </>
        ) : null}

        {/* Distribution */}
        {p.distribution.length > 0 && p.totalOutstanding > 0 ? (
          <>
            <SectionHeader title="Outstanding by loan" />
            <Card>
              <Row gap={space.lg} align="center">
                <Donut
                  size={150}
                  data={p.distribution.map((d, i) => ({ key: d.loanId, value: d.outstanding, color: colorOf(i) }))}
                  selected={slice}
                  onSelect={setSlice}
                  center={
                    <Stack gap={0} style={{ alignItems: 'center' }}>
                      <Text variant="caption" color="textMuted" numberOfLines={1}>
                        {selected ? selected.name : 'Total'}
                      </Text>
                      <Text variant="bodyStrong" numeric>
                        {formatINRCompact(selected ? selected.outstanding : p.totalOutstanding)}
                      </Text>
                    </Stack>
                  }
                />
                <Stack gap={space.sm} style={{ flex: 1 }}>
                  {p.distribution.map((d, i) => (
                    <LegendItem key={d.loanId} color={colorOf(i)} label={d.name} value={`${Math.round(d.share * 100)}%`} />
                  ))}
                </Stack>
              </Row>
            </Card>
          </>
        ) : null}

        {/* Principal vs interest */}
        <SectionHeader title="Principal vs interest" />
        <Card>
          <Stack gap={space.md}>
            <StackedBar
              parts={[
                { value: p.totalPrincipalRepaid, color: c.primary },
                { value: p.totalInterestPaid, color: c.warning },
                { value: p.totalOutstanding, color: c.borderStrong },
                { value: projected.interestRemaining, color: c.warningSoft },
              ]}
            />
            <LegendItem color={c.primary} label="Principal repaid" value={formatINR(p.totalPrincipalRepaid, { decimals: 'never' })} />
            <LegendItem color={c.warning} label="Interest paid" value={formatINR(p.totalInterestPaid, { decimals: 'never' })} />
            <LegendItem color={c.borderStrong} label="Principal remaining" value={formatINR(p.totalOutstanding, { decimals: 'never' })} />
            <LegendItem color={c.warningSoft} label="Interest still to pay (est.)" value={formatINR(projected.interestRemaining, { decimals: 'never' })} />
          </Stack>
        </Card>

        {/* Debt-free journey */}
        <SectionHeader title="Debt-free journey" />
        <Card>
          <KeyValue label="Total outstanding debt" value={formatINR(p.totalOutstanding)} />
          <KeyValue label="Debt reduced so far" value={formatINR(p.totalPrincipalRepaid)} valueColor="success" />
          <KeyValue label="Principal reduction this month" value={formatINR(p.monthlyDebtReduction)} />
          <KeyValue label="Estimated debt-free date" value={p.debtFreeDate ? formatDate(p.debtFreeDate) : '—'} />
          <KeyValue label="Repayment progress" value={`${(p.repaymentProgress * 100).toFixed(1)}%`} />
        </Card>

        <Card>
          <Row gap={space.md}>
            <Stack gap={2} style={{ flex: 1 }}>
              <Text variant="bodyStrong">Thinking of prepaying?</Text>
              <Text variant="caption" color="textMuted">
                Compare reducing your EMI vs your tenure before you pay.
              </Text>
            </Stack>
            <Button title="Simulate" size="sm" variant="secondary" onPress={() => router.push('/simulator')} />
          </Row>
        </Card>

        <Card>
          <Row gap={space.md}>
            <Stack gap={2} style={{ flex: 1 }}>
              <Text variant="bodyStrong">Reports and export</Text>
              <Text variant="caption" color="textMuted">
                Monthly outflow, interest paid and saved, PDF and CSV.
              </Text>
            </Stack>
            <Button title="Open" size="sm" variant="secondary" onPress={() => router.push('/reports')} />
          </Row>
        </Card>
      </ScrollPage>
      <Fab onPress={() => router.push('/add')} label="Add loan, payment or prepayment" />
    </View>
  );
}

function Count({ label, n, color }: { label: string; n: number; color: string }) {
  return (
    <Row gap={6}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text variant="label" color="textMuted">
        {label} <Text variant="label">{n}</Text>
      </Text>
    </Row>
  );
}
