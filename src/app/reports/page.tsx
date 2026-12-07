'use client';

import { useMemo, useState } from 'react';

import { useExport } from '@/hooks/useExport';
import { fileStamp, printPdf, saveCsv } from '@/lib/files';
import { formatINR, formatINRCompact, formatMonth } from '@/utils/format';
import { to } from '@/config/routes';
import { buildReport, loansCsv, paymentsCsv, reportHtml } from '@/features/reports/utils/reports';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { Button, Card, Divider, EmptyState, Figures, KeyValue, LegendItem, Row, SectionHeader, StatCard, Stack, Text, space, useColors } from '@/components/ui';

export default function ReportsScreen() {
  const loans = useAppStore((s) => s.loans);
  const portfolio = useAppStore((s) => s.portfolio);
  const asOf = useAppStore((s) => s.asOf);
  const c = useColors();
  const report = useMemo(() => buildReport(loans, asOf), [loans, asOf]);
  const { busy, run } = useExport();
  const [picked, setPicked] = useState<string | null>(null);

  if (loans.length === 0) {
    return (
      <Page title="Reports" back={to.dashboard}>
        <EmptyState icon="bar-chart" title="No loans yet" body="Reports appear once you add a loan and record payments." />
      </Page>
    );
  }

  const peak = Math.max(1, ...report.months.map((m) => m.total));
  const t = report.totals;
  const stamp = () => fileStamp(new Date());
  const h = (v: number) => (v / peak) * 132;
  const SERIES = [
    { key: 'emi', label: 'EMIs', color: c.chart[0]! },
    { key: 'prepaid', label: 'Prepayments', color: c.chart[1]! },
    { key: 'charges', label: 'Charges', color: c.chart[2]! },
  ] as const;
  const latest = [...report.months].reverse().find((m) => m.total > 0) ?? report.months[report.months.length - 1];
  const shown = report.months.find((m) => m.month === picked) ?? latest;

  return (
    <Page title="Reports" back={to.dashboard}>
      <Figures>
        <StatCard label="Total paid" value={formatINR(t.paid, { decimals: 'never' })} hint="EMIs, prepayments and charges" />
        <StatCard label="Outstanding" value={formatINR(t.outstanding, { decimals: 'never' })} />
        <StatCard label="Interest paid" value={formatINR(t.interestPaid, { decimals: 'never' })} />
        <StatCard label="Interest saved" value={formatINR(t.interestSaved, { decimals: 'never' })} tone="success" hint="By prepaying, estimated" />
      </Figures>

      <SectionHeader title="Money paid, last 12 months" />
      <Card>
        <Stack gap={space.md}>
          <Row gap={space.lg} wrap>
            {SERIES.map((x) => (
              <LegendItem key={x.key} color={x.color} label={x.label} />
            ))}
          </Row>
          <div>
            <div className="columns" role="group" aria-label="Money paid each month, last 12 months. Choose a month for its breakdown.">
              {report.months.map((m) => (
                <button
                  key={m.month}
                  type="button"
                  className="column"
                  aria-pressed={shown?.month === m.month}
                  aria-label={`${formatMonth(`${m.month}-01`)}: ${formatINR(m.total, { decimals: 'never' })}`}
                  onClick={() => setPicked(m.month)}
                  onMouseEnter={() => setPicked(m.month)}
                  onFocus={() => setPicked(m.month)}
                >
                  <span className="column-stack">
                    {[...SERIES].reverse().map((x) => (m[x.key] > 0 ? <span key={x.key} style={{ height: Math.max(2, h(m[x.key])), background: x.color }} /> : null))}
                  </span>
                </button>
              ))}
            </div>
            <div className="column-labels" aria-hidden="true">
              {report.months.map((m) => (
                <span key={m.month}>{formatMonth(`${m.month}-01`).slice(0, 3)}</span>
              ))}
            </div>
          </div>
          {shown ? (
            <Stack gap={4} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--surfaceAlt)' }} aria-live="polite">
              <Row justify="space-between">
                <Text variant="bodyStrong">{formatMonth(`${shown.month}-01`)}</Text>
                <Text variant="bodyStrong" numeric>
                  {formatINR(shown.total, { decimals: 'never' })}
                </Text>
              </Row>
              {SERIES.map((x) =>
                shown[x.key] > 0 ? <LegendItem key={x.key} color={x.color} label={x.label} value={formatINR(shown[x.key], { decimals: 'never' })} /> : null,
              )}
              {shown.total === 0 ? (
                <Text variant="label" color="textMuted">
                  Nothing paid this month.
                </Text>
              ) : null}
            </Stack>
          ) : null}
        </Stack>
        <Divider style={{ margin: `${space.md}px 0` }} />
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
      <Card list>
        {report.loans.map((l, i) => (
          <div key={l.loanId}>
            {i > 0 ? <Divider /> : null}
            <Stack gap={4} style={{ padding: `${space.md}px 0` }}>
              <Row justify="space-between">
                <Text variant="bodyStrong">{l.name}</Text>
                <Text variant="caption" color="textMuted">
                  {l.status === 'active' ? `${formatINRCompact(l.outstanding)} left` : l.status}
                </Text>
              </Row>
              <Text variant="caption" color="textMuted">
                {`Repaid ${formatINRCompact(l.principalRepaid)} of ${formatINRCompact(l.borrowed)}, interest ${formatINRCompact(l.interestPaid)}${l.fees ? `, charges ${formatINRCompact(l.fees)}` : ''}${l.interestSaved ? `, saved ${formatINRCompact(l.interestSaved)}` : ''}`}
              </Text>
            </Stack>
          </div>
        ))}
      </Card>

      <SectionHeader title="Export" />
      <Stack gap={space.sm}>
        <Button title="PDF report" loading={busy === 'pdf'} onClick={() => void run('pdf', () => printPdf(`payoff-report-${stamp()}.pdf`, reportHtml(loans, portfolio, asOf)))} />
        <Button
          title="Payment history (CSV)"
          variant="secondary"
          loading={busy === 'payments'}
          onClick={() => void run('payments', () => saveCsv(`payoff-payments-${stamp()}.csv`, paymentsCsv(loans)))}
        />
        <Button
          title="Loans summary (CSV)"
          variant="secondary"
          loading={busy === 'loans'}
          onClick={() => void run('loans', () => saveCsv(`payoff-loans-${stamp()}.csv`, loansCsv(loans)))}
        />
        <Text variant="caption" color="textFaint">
          The PDF opens your browser&apos;s print dialog: choose &quot;Save as PDF&quot;. CSV files open in Excel or Google Sheets; amounts are in rupees.
        </Text>
      </Stack>
    </Page>
  );
}
