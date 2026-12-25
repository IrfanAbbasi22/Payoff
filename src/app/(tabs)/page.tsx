'use client';

import Link from 'next/link';
import { useMemo } from 'react';

import { DriveConnectCard } from '@/features/sync/components/DriveConnectCard';
import { InstallmentItem } from '@/features/loans/components/InstallmentItem';
import { CashbookCard } from '@/features/cashbook/components/CashbookCard';
import { SavingsCard } from '@/features/savings/components/SavingsCard';
import { DuesCard } from '@/features/dues/components/DuesCard';
import { CardsCard } from '@/features/cards/components/CardsCard';
import { TargetsCard } from '@/features/targets/components/TargetsCard';
import { PinnedNotes } from '@/features/notes/components/PinnedNotes';
import { formatINR, formatMonth, pluralize } from '@/utils/format';
import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import {
  Amount,
  Badge,
  Card,
  Divider,
  EmiStrip,
  EmptyState,
  Fab,
  Icon,
  Figures,
  LegendItem,
  ListRow,
  ProgressBar,
  Row,
  SectionHeader,
  SegmentedBar,
  StatCard,
  Stack,
  Text,
  space,
  useColors,
} from '@/components/ui';

const HERO_LOANS = 4;
const MAX_PARTS = 6;

export default function Dashboard() {
  const c = useColors();
  const loans = useAppStore((s) => s.loans);
  const p = useAppStore((s) => s.portfolio);
  const asOf = useAppStore((s) => s.asOf);
  const cashbooks = useAppStore((s) => s.cashbooks);
  const savings = useAppStore((s) => s.savings);
  const dues = useAppStore((s) => s.dues);
  const cards = useAppStore((s) => s.cards);
  const notes = useAppStore((s) => s.notes);
  const targets = useAppStore((s) => s.targets);
  const hasOpenDues = dues.summary.toMe.items.length + dues.summary.byMe.items.length > 0;

  const active = useMemo(() => loans.filter((l) => l.loan.status === 'active'), [loans]);
  const totals = useMemo(
    () =>
      active.reduce(
        (s, l) => ({
          interestRemaining: s.interestRemaining + l.snapshot.totals.interestRemaining,
          emisLeft: s.emisLeft + l.snapshot.remainingInstallments,
          borrowed: s.borrowed + l.snapshot.totals.principalRepaid + l.snapshot.outstanding,
        }),
        { interestRemaining: 0, emisLeft: 0, borrowed: 0 },
      ),
    [active],
  );

  if (!p || loans.length === 0) {
    return (
      <Page title="Payoff" large sync>
        {cashbooks.map((b) => (
          <CashbookCard key={b.business.id} book={b} />
        ))}
        {savings.entries.length > 0 ? <SavingsCard savings={savings} /> : null}
        {hasOpenDues ? <DuesCard dues={dues} /> : null}
        {cards.cards.length > 0 ? <CardsCard cards={cards} /> : null}
        {targets.totals.activeCount > 0 ? <TargetsCard targets={targets} /> : null}
        <PinnedNotes notes={notes} />
        <EmptyState
          icon="logo"
          title="Start with your first loan"
          body="Enter the amount, rate and EMI from your loan papers. Payoff builds the schedule and stamps each EMI paid as you go, all the way to zero."
          action={
            <Stack gap={space.sm} style={{ alignSelf: 'stretch', maxWidth: 380, width: '100%', margin: '8px auto 0' }}>
              <Link href={to.newLoan} className="btn btn-primary">
                Add your first loan
              </Link>
              <DriveConnectCard welcome />
              <Link href={to.simulator} className="btn btn-ghost">
                Try the prepayment simulator
              </Link>
            </Stack>
          }
        />
      </Page>
    );
  }

  const m = p.thisMonth;
  // A loan keeps its colour: its slot follows the order loans were added, not their size.
  const slot = new Map(loans.map((l, i) => [l.loan.id, i]));
  const parts: { key: string; name: string; outstanding: number; share: number; color: string }[] = p.distribution
    .slice(0, MAX_PARTS)
    .map((d) => ({ key: d.loanId, name: d.name, outstanding: d.outstanding, share: d.share, color: c.chart[(slot.get(d.loanId) ?? 0) % c.chart.length]! }));
  const rest = p.distribution.slice(MAX_PARTS);
  if (rest.length > 0) {
    parts.push({
      key: 'other',
      name: `${rest.length} more`,
      outstanding: rest.reduce((s, d) => s + d.outstanding, 0),
      share: rest.reduce((s, d) => s + d.share, 0),
      color: c.textFaint,
    });
  }
  const paidSoFar = p.totalPrincipalRepaid + p.totalInterestPaid;
  const interestPerHundred = paidSoFar > 0 ? Math.round((p.totalInterestPaid / paidSoFar) * 100) : null;
  const interestTotal = p.totalInterestPaid + totals.interestRemaining;

  return (
    <Page title="Payoff" large sync fab={<Fab href={to.add} label="Add a loan, payment or prepayment" />}>
      <DriveConnectCard />

      {/* The passbook cover: what's left, and every EMI of every loan. */}
      <section className="hero" aria-label="What you owe">
        <Stack gap={6}>
          <Amount paise={p.totalOutstanding} variant="hero" as="p" />
          <Text variant="body" color="onHeroMuted">
            {`left to pay on ${pluralize(p.activeLoans, 'loan')}.`}
            {p.debtFreeDate ? ` Debt-free by ${formatMonth(p.debtFreeDate)}, ${pluralize(totals.emisLeft, 'EMI')} to go.` : ''}
          </Text>
          {targets.totals.activeCount > 0 ? (
            <Link href={to.targets} className="t t-label" style={{ color: 'var(--onHeroMuted)' }}>
              {`Savings targets: ${formatINR(targets.totals.saved)} saved`}
            </Link>
          ) : null}
        </Stack>
        {active.length > 0 ? (
          <div className="hero-rows">
            {active.slice(0, HERO_LOANS).map((l) => {
              const paid = l.snapshot.priorEmis + l.snapshot.schedule.filter((r) => r.status === 'paid').length;
              return (
                <Link key={l.loan.id} href={to.loan(l.loan.id)} className="hero-row stack" style={{ gap: 8 }}>
                  <Row justify="space-between" gap={space.md}>
                    <Text variant="bodyStrong" color="onHero" numberOfLines={1}>
                      {l.loan.name}
                    </Text>
                    <Text variant="label" color="onHeroMuted" numeric style={{ flexShrink: 0 }}>
                      {paid} of {l.snapshot.priorEmis + l.snapshot.schedule.length} paid
                    </Text>
                  </Row>
                  <EmiStrip schedule={l.snapshot.schedule} prior={l.snapshot.priorEmis} stampIn />
                </Link>
              );
            })}
            {active.length > HERO_LOANS ? (
              <Link href={to.loans} className="t t-label" style={{ color: 'var(--onHeroMuted)' }}>
                {`${pluralize(active.length - HERO_LOANS, 'more loan')} on the Loans page`}
              </Link>
            ) : null}
          </div>
        ) : null}
      </section>

      {p.overdue.length > 0 ? (
        <section className="callout overdue-box" role="alert">
          <Row gap={space.md}>
            <Icon name="alert-circle" color="danger" />
            <Text variant="bodyStrong">{`${pluralize(p.overdue.length, 'EMI')} overdue`}</Text>
          </Row>
          <Stack gap={0}>
            {p.overdue.slice(0, 3).map((o) => (
              <InstallmentItem key={`${o.loanId}-${o.row.seq}`} loanId={o.loanId} loanName={o.loanName} row={o.row} asOf={asOf} />
            ))}
          </Stack>
        </section>
      ) : null}

      {cashbooks.map((b) => (
        <CashbookCard key={b.business.id} book={b} />
      ))}
      {savings.entries.length > 0 ? <SavingsCard savings={savings} /> : null}
      {hasOpenDues ? <DuesCard dues={dues} /> : null}
      {cards.cards.length > 0 ? <CardsCard cards={cards} /> : null}
      <PinnedNotes notes={notes} />

      {/* This month */}
      <SectionHeader title={`EMIs in ${formatMonth(asOf)}`} action="Calendar" href={to.calendar} />
      <Card>
        {m.total === 0 ? (
          <Text color="textMuted">No EMIs fall due this month.</Text>
        ) : (
          <Stack gap={space.md}>
            <Row justify="space-between" align="flex-end" gap={space.md}>
              <Stack gap={2}>
                <Text variant="label" color="textMuted">
                  Due this month
                </Text>
                <Amount paise={m.total} variant="title" />
              </Stack>
              <Stack gap={2} style={{ alignItems: 'flex-end' }}>
                <Text variant="label" color="textMuted">
                  {m.remaining > 0 ? 'Still to pay' : 'All paid'}
                </Text>
                <Text variant="heading" numeric color={m.remaining > 0 ? 'text' : 'success'}>
                  {formatINR(m.remaining)}
                </Text>
              </Stack>
            </Row>
            <ProgressBar value={m.paid / m.total} label="Paid this month" />
            <Row gap={space.sm} wrap>
              {m.paidCount ? <Badge label={`${m.paidCount} paid`} fg="success" bg="successSoft" icon="checkmark" /> : null}
              {m.pendingCount ? <Badge label={`${m.pendingCount} due`} icon="time" /> : null}
              {m.partialCount ? <Badge label={`${m.partialCount} partly paid`} fg="warning" bg="warningSoft" icon="ellipse" /> : null}
              {m.overdueCount ? <Badge label={`${m.overdueCount} overdue`} fg="danger" bg="dangerSoft" icon="alert-circle" /> : null}
            </Row>
          </Stack>
        )}
      </Card>

      {p.upcoming.length > 0 ? (
        <>
          <SectionHeader title="Coming up" />
          <Card list>
            {p.upcoming.slice(0, 5).map((u, i) => (
              <div key={`${u.loanId}-${u.row.seq}`}>
                {i > 0 ? <Divider /> : null}
                <InstallmentItem loanId={u.loanId} loanName={u.loanName} row={u.row} asOf={asOf} />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="So far" />
      <Figures four>
        <StatCard label="Monthly EMI" value={formatINR(p.monthlyEmiCommitment, { decimals: 'never' })} hint={pluralize(p.activeLoans, 'active loan')} />
        <StatCard label="Repaid" value={formatINR(p.totalRepaid, { decimals: 'never' })} hint="EMIs and prepayments" />
        <StatCard label="Interest paid" value={formatINR(p.totalInterestPaid, { decimals: 'never' })} />
        <StatCard label="Interest saved" value={formatINR(p.totalInterestSaved, { decimals: 'never' })} tone="success" hint="By prepaying, estimated" />
      </Figures>

      {/* Principal and interest: two meters, each against its own whole. */}
      <SectionHeader title="Where your money goes" />
      <Card>
        <Stack gap={space.lg}>
          {interestPerHundred !== null ? (
            <Text>
              Of every ₹100 you have paid, <Text variant="bodyStrong">₹{interestPerHundred}</Text> went to interest.
            </Text>
          ) : null}
          <MeterRow
            label="Principal repaid"
            figure={`${formatINR(p.totalPrincipalRepaid, { decimals: 'never' })} of ${formatINR(totals.borrowed, { decimals: 'never' })}`}
            value={totals.borrowed > 0 ? p.totalPrincipalRepaid / totals.borrowed : 0}
            color={c.chart[0]!}
          />
          <MeterRow
            label="Interest paid"
            figure={`${formatINR(p.totalInterestPaid, { decimals: 'never' })} of about ${formatINR(interestTotal, { decimals: 'never' })}`}
            value={interestTotal > 0 ? p.totalInterestPaid / interestTotal : 0}
            color={c.chart[1]!}
          />
        </Stack>
      </Card>

      {parts.length > 1 ? (
        <>
          <SectionHeader title="Outstanding by loan" />
          <Card>
            <Stack gap={space.md}>
              <SegmentedBar label="Outstanding by loan" parts={parts.map((d) => ({ value: d.outstanding, color: d.color, label: d.name }))} />
              {parts.map((d) => (
                <LegendItem
                  key={d.key}
                  color={d.color}
                  label={d.name}
                  value={formatINR(d.outstanding, { decimals: 'never' })}
                  detail={`${Math.round(d.share * 100)}%`}
                />
              ))}
            </Stack>
          </Card>
        </>
      ) : null}

      <Card list>
        <ListRow title="Prepayment simulator" subtitle="See what a lump sum saves: a lower EMI or a shorter loan" href={to.simulator} />
        <Divider />
        <ListRow title="Reports and export" subtitle="Monthly outflow, interest paid and saved, as PDF or CSV" href={to.reports} />
      </Card>
    </Page>
  );
}

function MeterRow({ label, figure, value, color }: { label: string; figure: string; value: number; color: string }) {
  return (
    <Stack gap={8}>
      <Row justify="space-between" gap={space.md} align="baseline">
        <Row gap={8}>
          <span className="swatch" style={{ background: color }} />
          <Text variant="label">{label}</Text>
        </Row>
        <Text variant="label" color="textMuted" numeric align="right">
          {figure}
        </Text>
      </Row>
      <ProgressBar value={value} color={color} label={label} />
    </Stack>
  );
}
