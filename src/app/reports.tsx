import { useMemo } from 'react';
import { View } from 'react-native';

import { useExport } from '../features/useExport';
import { formatINR, formatINRCompact, formatMonth } from '../lib/format';
import { buildReport, loansCsv, paymentsCsv, reportHtml } from '../lib/reports';
import { fileStamp, shareCsv, sharePdf } from '../platform/files';
import { useAppStore } from '../stores/appStore';
import { Button, Card, Divider, EmptyState, KeyValue, LegendItem, Row, Screen, SectionHeader, StatCard, Stack, Text, space, useColors } from '../ui';

export default function ReportsScreen() {
  const loans = useAppStore((s) => s.loans);
  const portfolio = useAppStore((s) => s.portfolio);
  const asOf = useAppStore((s) => s.asOf);
  const c = useColors();
  const report = useMemo(() => buildReport(loans, asOf), [loans, asOf]);
  const { busy, run } = useExport();

  if (loans.length === 0) return <EmptyState icon="bar-chart-outline" title="No loans yet" body="Reports appear once you add a loan and record payments." />;

  const peak = Math.max(1, ...report.months.map((m) => m.total));
  const t = report.totals;
  const stamp = () => fileStamp(new Date());

  return (
    <Screen>
      <Row gap={space.sm}>
        <StatCard style={{ flex: 1 }} label="Total paid" value={formatINR(t.paid, { decimals: 'never' })} hint="EMIs, prepayments and charges" />
        <StatCard style={{ flex: 1 }} label="Outstanding" value={formatINR(t.outstanding, { decimals: 'never' })} />
      </Row>
      <Row gap={space.sm}>
        <StatCard style={{ flex: 1 }} label="Interest paid" value={formatINR(t.interestPaid, { decimals: 'never' })} tone="warning" />
        <StatCard style={{ flex: 1 }} label="Interest saved (est.)" value={formatINR(t.interestSaved, { decimals: 'never' })} tone="success" />
      </Row>

      <SectionHeader title="Money paid, last 12 months" />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 140, gap: 4 }} accessibilityLabel="Monthly payments chart">
          {report.months.map((m) => {
            const h = (v: number) => (v / peak) * 120;
            return (
              <View key={m.month} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
                <View style={{ width: '100%', maxWidth: 18, borderRadius: 3, overflow: 'hidden' }}>
                  {m.charges ? <View style={{ height: Math.max(1, h(m.charges)), backgroundColor: c.danger }} /> : null}
                  {m.prepaid ? <View style={{ height: Math.max(1, h(m.prepaid)), backgroundColor: c.chart[1] }} /> : null}
                  {m.emi ? <View style={{ height: Math.max(1, h(m.emi)), backgroundColor: c.primary }} /> : null}
                </View>
                <Text variant="caption" color="textFaint" style={{ fontSize: 9, marginTop: 4 }}>
                  {formatMonth(`${m.month}-01`).slice(0, 3)}
                </Text>
              </View>
            );
          })}
        </View>
        <Row gap={space.lg} wrap style={{ marginTop: space.md }}>
          <LegendItem color={c.primary} label="EMIs" />
          <LegendItem color={c.chart[1]!} label="Prepayments" />
          <LegendItem color={c.danger} label="Charges" />
        </Row>
        <Divider style={{ marginVertical: space.md }} />
        {report.months
          .slice()
          .reverse()
          .filter((m) => m.total > 0)
          .slice(0, 6)
          .map((m) => (
            <KeyValue key={m.month} label={formatMonth(`${m.month}-01`)} value={formatINR(m.total, { decimals: 'never' })} />
          ))}
        {report.months.every((m) => m.total === 0) ? <Text color="textMuted">No payments recorded in this period.</Text> : null}
      </Card>

      <SectionHeader title="By loan" />
      <Card padded={false} style={{ paddingHorizontal: space.md }}>
        {report.loans.map((l, i) => (
          <View key={l.loanId}>
            {i > 0 ? <Divider /> : null}
            <Stack gap={4} style={{ paddingVertical: space.md }}>
              <Row justify="space-between">
                <Text variant="bodyStrong">{l.name}</Text>
                <Text variant="caption" color="textMuted">
                  {l.status === 'active' ? `${formatINRCompact(l.outstanding)} left` : l.status}
                </Text>
              </Row>
              <Text variant="caption" color="textMuted">
                {`Principal ${formatINRCompact(l.principalRepaid)} of ${formatINRCompact(l.borrowed)} · interest ${formatINRCompact(l.interestPaid)}${l.fees ? ` · charges ${formatINRCompact(l.fees)}` : ''}${l.interestSaved ? ` · saved ${formatINRCompact(l.interestSaved)}` : ''}`}
              </Text>
            </Stack>
          </View>
        ))}
      </Card>

      <SectionHeader title="Export" />
      <Stack gap={space.sm}>
        <Button
          title="PDF report"
          loading={busy === 'pdf'}
          onPress={() => void run('pdf', () => sharePdf(`payoff-report-${stamp()}.pdf`, reportHtml(loans, portfolio, asOf)))}
        />
        <Button
          title="Payment history (CSV)"
          variant="secondary"
          loading={busy === 'payments'}
          onPress={() => void run('payments', () => shareCsv(`payoff-payments-${stamp()}.csv`, paymentsCsv(loans)))}
        />
        <Button
          title="Loans summary (CSV)"
          variant="secondary"
          loading={busy === 'loans'}
          onPress={() => void run('loans', () => shareCsv(`payoff-loans-${stamp()}.csv`, loansCsv(loans)))}
        />
        <Text variant="caption" color="textFaint">
          CSV files open in Excel or Google Sheets. Amounts are in rupees.
        </Text>
      </Stack>
    </Screen>
  );
}
