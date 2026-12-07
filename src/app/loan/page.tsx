'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { Activity } from '@/lib/db/queries/activities';
import { InstallmentItem } from '@/features/loans/components/InstallmentItem';
import { loanKind, repaidShare } from '@/features/loans/components/LoanCard';
import { useActivities } from '@/features/loans/hooks/useActivities';
import { useExport } from '@/hooks/useExport';
import { saveCsv } from '@/lib/files';
import { formatDate, formatINR, formatMonths, formatPercentBp } from '@/utils/format';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { scheduleCsv } from '@/features/reports/utils/reports';
import { CLOSURE_LABEL, reopenLoan } from '@/features/loans/services/closureService';
import { deleteLoan, setArchived } from '@/features/loans/services/loanService';
import { markPastEmisPaid } from '@/features/payments/services/paymentService';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore, useLoanState } from '@/hooks/useAppStore';
import {
  Alert,
  Amount,
  Badge,
  Button,
  Callout,
  Card,
  Divider,
  EmiStrip,
  EmptyState,
  Icon,
  KeyValue,
  LinkButton,
  ListRow,
  ProgressBar,
  Row,
  SectionHeader,
  Stack,
  Text,
  space,
  useColors,
  type IconName,
} from '@/components/ui';

const ACTIVITY_ICON: Partial<Record<Activity['kind'], IconName>> = {
  loan_created: 'flag',
  emi_paid: 'checkmark-circle',
  emi_partial: 'ellipse',
  payment_edited: 'create',
  payment_deleted: 'trash',
  prepayment: 'trending-down',
  prepayment_edited: 'create',
  prepayment_deleted: 'trash',
  balance_adjusted: 'swap-vertical',
  balance_adjustment_removed: 'trash',
  terms_changed: 'repeat',
  terms_change_removed: 'trash',
  emi_changed: 'repeat',
  loan_closed: 'checkmark-done',
  loan_reopened: 'refresh',
  loan_archived: 'archive',
};

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export default function LoanDetailsScreen() {
  const id = useParam('id');
  const state = useLoanState(id);
  const asOf = useAppStore((s) => s.asOf);
  const activities = useActivities(id);
  const c = useColors();
  const nav = useNav();
  const [showAssumptions, setShowAssumptions] = useState(false);
  const { busy, run } = useExport();

  if (!state) {
    return (
      <Page title="Loan" back={to.loans}>
        <EmptyState icon="alert-circle" title="Loan not found" body="It may have been deleted." />
      </Page>
    );
  }
  const { loan, snapshot } = state;
  const t = snapshot.totals;
  const upcoming = snapshot.schedule.filter((r) => r.status !== 'paid').slice(0, 3);
  const mismatch = snapshot.warnings.find((w) => w.code === 'EMI_TERMS_MISMATCH');
  const active = loan.status === 'active';
  const unrecorded = snapshot.schedule.filter((r) => r.dueDate <= asOf && r.paidAmount === 0 && r.emi > 0);
  const prepayments = [...state.facts.prepayments].reverse();

  const confirmBackfill = () =>
    Alert.alert(
      `Mark ${unrecorded.length} past EMI${unrecorded.length === 1 ? '' : 's'} as paid?`,
      'Each is recorded as a full auto-debit payment on its due date. You can edit or delete any of them later.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark paid', onPress: () => void mutate((ctx) => markPastEmisPaid(ctx, loan.id)) },
      ],
    );

  const confirmReopen = () =>
    Alert.alert('Reopen this loan?', 'It becomes active again with its remaining schedule. A final payment recorded at closure stays as a prepayment.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reopen', onPress: () => void mutate((ctx) => reopenLoan(ctx, loan.id)) },
    ]);

  const confirmDelete = () =>
    Alert.alert('Delete this loan?', `${loan.name} and all its payments will be permanently removed. Archive it instead to keep the history.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void mutate((ctx) => deleteLoan(ctx, loan.id)).then(() => nav.back(to.loans)),
      },
    ]);

  return (
    <Page title={loan.name} back={to.loans} actions={<HeaderAction label="Edit" ariaLabel="Edit loan" onClick={() => nav.push(to.editLoan(loan.id))} />}>
      {/* Overview: this loan's passbook cover */}
      <section className="hero" aria-label="Outstanding principal">
        <Stack gap={6}>
          <Row justify="space-between" gap={space.md}>
            <Text variant="label" color="onHeroMuted">
              {loanKind(loan)}
            </Text>
            {loan.status === 'closed' ? <Badge label="Closed" fg="onHero" stamp /> : loan.status === 'archived' ? <Badge label="Archived" icon="archive" /> : null}
          </Row>
          <Amount paise={snapshot.outstanding} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted">
            {snapshot.lastLenderCheckpoint
              ? `Outstanding principal. Your lender confirmed ${formatINR(snapshot.lastLenderCheckpoint.balance)} on ${formatDate(snapshot.lastLenderCheckpoint.date)}; later figures are estimates.`
              : 'Outstanding principal, calculated from your records.'}
          </Text>
        </Stack>
        <div className="hero-rows" style={{ gap: 10 }}>
          <Row justify="space-between" gap={space.md}>
            <Text variant="bodyStrong" color="onHero" numeric>
              {snapshot.priorEmis + snapshot.schedule.filter((r) => r.status === 'paid').length} of {snapshot.priorEmis + snapshot.schedule.length} EMIs paid
            </Text>
            <Text variant="label" color="onHeroMuted" numeric>
              {snapshot.remainingInstallments > 0 ? `${formatMonths(snapshot.remainingInstallments)} to go` : 'None left'}
            </Text>
          </Row>
          <EmiStrip schedule={snapshot.schedule} prior={snapshot.priorEmis} />
        </div>
      </section>
      <Card>
        <Stack gap={space.md}>
          <div>
            <KeyValue label="Monthly EMI" value={formatINR(snapshot.currentEmi || loan.emi)} />
            <KeyValue label="Interest rate" value={`${formatPercentBp(loan.annualRate)} ${loan.interestType === 'flat' ? 'flat' : 'reducing'}`} />
            {/* A loan added part-way stores its figures from the last EMI before it was added. */}
            {loan.priorEmis === null || loan.originalAmount !== loan.principal ? (
              <KeyValue label="Original loan amount" value={formatINR(loan.originalAmount)} />
            ) : null}
            <KeyValue label={loan.priorEmis === null ? 'Start date' : 'Tracking from'} value={formatDate(loan.startDate)} />
            <KeyValue label="Estimated end date" value={snapshot.projectedCloseDate ? formatDate(snapshot.projectedCloseDate) : '—'} />
            <KeyValue label="Remaining" value={`${snapshot.remainingInstallments} EMIs (${formatMonths(snapshot.remainingInstallments)})`} />
            <KeyValue label="EMI date" value={`${ordinal(loan.emiDay)} of every month`} />
          </div>
        </Stack>
      </Card>

      {mismatch && mismatch.code === 'EMI_TERMS_MISMATCH' ? (
        <Callout tone="warning" title="EMI and terms don't match">
          {`The terms imply an EMI of ${formatINR(mismatch.expectedEmi)}, but the loan uses ${formatINR(mismatch.givenEmi)}. The schedule follows your EMI. Edit the loan to fix the rate or EMI.`}
        </Callout>
      ) : null}

      {loan.status === 'closed' && loan.closedOn ? (
        <Callout tone="success" title={`Closed on ${formatDate(loan.closedOn)}`}>
          {loan.closureKind ? CLOSURE_LABEL[loan.closureKind] : 'Closed'}
        </Callout>
      ) : null}

      {active && snapshot.outstanding === 0 ? (
        <Callout tone="success" title="Principal fully repaid">
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              Once your lender confirms (NOC / closure letter), mark the loan closed.
            </Text>
            <Link href={to.closeLoan(loan.id)} className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
              Close loan
            </Link>
          </Stack>
        </Callout>
      ) : null}

      {active && unrecorded.length > 1 ? (
        <Callout tone="info" title={`${unrecorded.length} past EMIs aren't recorded yet`}>
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              If they were paid on time (e.g. auto-debit), record them all at once.
            </Text>
            <Button title={`Mark ${unrecorded.length} as paid`} size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onClick={confirmBackfill} />
          </Stack>
        </Callout>
      ) : null}

      {active ? (
        <Stack gap={space.sm}>
          <Link href={to.newPayment({ loanId: loan.id })} className="btn btn-primary">
            Record EMI payment
          </Link>
          <div className="two-col" style={{ gap: space.sm }}>
            {snapshot.outstanding === 0 ? (
              <Button title="Prepay" variant="secondary" disabled />
            ) : (
              <Link href={to.newPrepayment({ loanId: loan.id })} className="btn btn-secondary">
                Prepay
              </Link>
            )}
            <Link href={to.schedule(loan.id)} className="btn btn-secondary">
              Schedule
            </Link>
          </div>
        </Stack>
      ) : (
        <Link href={to.schedule(loan.id)} className="btn btn-secondary">
          View schedule
        </Link>
      )}

      {upcoming.length > 0 && active ? (
        <>
          <SectionHeader title="Next EMIs" />
          <Card>
            {upcoming.map((r, i) => (
              <div key={r.seq}>
                {i > 0 ? <Divider /> : null}
                <InstallmentItem loanId={loan.id} loanName={loan.name} row={r} asOf={asOf} showLoan={false} />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      {/* Repayment progress */}
      <SectionHeader title="Repayment progress" />
      <Card>
        <Stack gap={space.md}>
          <Stack gap={8}>
            <Row justify="space-between" gap={space.md} align="baseline">
              <Text variant="label">Principal repaid</Text>
              <Text variant="label" color="textMuted" numeric align="right">
                {formatINR(t.principalRepaid)} of {formatINR(t.principalRepaid + snapshot.outstanding)}
              </Text>
            </Row>
            <ProgressBar value={repaidShare(state)} color={c.chart[0]} label="Principal repaid" />
          </Stack>
          <Divider />
          <div>
            <KeyValue label="Total paid (EMIs + prepayments)" value={formatINR(t.repaid)} />
            <KeyValue label="Interest paid" value={formatINR(t.interestPaid)} />
            <KeyValue label="Prepayments" value={formatINR(t.prepaid)} />
            <KeyValue label="Fees and charges" value={formatINR(t.feesPaid)} />
            <KeyValue label="Interest still to pay (est.)" value={formatINR(t.interestRemaining)} />
            <KeyValue label="Total interest over the loan (est.)" value={formatINR(t.totalInterest)} />
            <KeyValue label="Interest saved by prepaying (est.)" value={formatINR(t.interestSaved)} valueColor="success" />
          </div>
        </Stack>
      </Card>

      {prepayments.length > 0 ? (
        <>
          <SectionHeader title="Prepayments" />
          <Card list>
            {prepayments.map((p, i) => {
              const e = snapshot.prepaymentEffects.find((x) => x.prepaymentId === p.id);
              return (
                <div key={p.id}>
                  {i > 0 ? <Divider /> : null}
                  <ListRow
                    title={formatINR(p.amount)}
                    subtitle={`${formatDate(p.effectiveDate)}, ${p.strategy === 'reduce_emi' ? 'lowered the EMI' : 'shortened the loan'}`}
                    href={to.prepayment(p.id)}
                    right={
                      e && e.interestSaved > 0 ? (
                        <Text variant="label" color="success" numeric>
                          saves {formatINR(e.interestSaved, { decimals: 'never' })}
                        </Text>
                      ) : undefined
                    }
                  />
                </div>
              );
            })}
          </Card>
        </>
      ) : null}

      {/* Activity */}
      <SectionHeader title="Activity" />
      <Card>
        {activities.length === 0 ? (
          <Text color="textMuted">No activity yet.</Text>
        ) : (
          <Stack gap={space.md}>
            {activities.map((a) => (
              <Row key={a.id} align="flex-start" gap={space.md}>
                <Icon name={ACTIVITY_ICON[a.kind] ?? 'ellipse'} size={18} color="textMuted" />
                <Stack gap={2} style={{ flex: 1 }}>
                  <Text variant="label">{a.summary}</Text>
                  <Text variant="caption" color="textFaint">
                    {formatDate(a.occurredOn)}
                  </Text>
                </Stack>
              </Row>
            ))}
          </Stack>
        )}
      </Card>

      <LinkButton onClick={() => setShowAssumptions((s) => !s)}>{showAssumptions ? 'Hide' : 'How this is calculated'}</LinkButton>
      {showAssumptions ? (
        <Card>
          <Stack gap={space.sm}>
            {[
              loan.interestType === 'flat'
                ? 'Flat rate: interest is the same every month, charged on the original principal.'
                : 'Reducing balance: each month’s interest = opening principal × annual rate ÷ 12.',
              'An EMI counts as paid only when you record payments covering it. Partial payments cover interest first, then principal.',
              loan.prepayAccrual === 'daily'
                ? 'A prepayment mid-month reduces interest from its date (day-weighted for that month).'
                : 'A prepayment mid-month reduces interest from the next EMI.',
              loan.emiRounding === 'rupee' ? 'EMIs are rounded to the nearest rupee; the last EMI absorbs the difference.' : 'EMIs are exact to the paisa.',
              'Lenders can differ slightly. When your lender shows a different balance, enter it as a correction and Payoff will follow their figure.',
            ].map((line) => (
              <Text key={line} variant="label" color="textMuted">
                • {line}
              </Text>
            ))}
          </Stack>
        </Card>
      ) : null}

      <SectionHeader title="Manage" />
      <Card list>
        {active ? (
          <>
            <ListRow title="Lender shows a different balance" subtitle="Correct the outstanding to match your lender" href={to.correctLoan(loan.id)} />
            <Divider />
            <ListRow title="Rate or EMI changed" subtitle="Floating rate change or renegotiated EMI" href={to.correctLoan(loan.id, 'terms')} />
            <Divider />
            <ListRow title="Close loan" subtitle="Paid off, foreclosed or settled" href={to.closeLoan(loan.id)} />
            <Divider />
          </>
        ) : null}
        {loan.status === 'closed' ? (
          <>
            <ListRow title="Reopen loan" subtitle="If it was closed by mistake" onClick={confirmReopen} />
            <Divider />
          </>
        ) : null}
        <ListRow
          title={busy === 'schedule' ? 'Preparing…' : 'Export schedule (CSV)'}
          subtitle="Full amortization table for a spreadsheet"
          onClick={() => void run('schedule', () => saveCsv(`${loan.name.replace(/[^\w-]+/g, '-')}-schedule.csv`, scheduleCsv(state)))}
        />
      </Card>

      <Row gap={space.sm}>
        {loan.status !== 'closed' ? (
          <Button
            title={loan.status === 'archived' ? 'Restore' : 'Archive'}
            variant="secondary"
            style={{ flex: 1 }}
            onClick={() => void mutate((ctx) => setArchived(ctx, loan.id, loan.status !== 'archived'))}
          />
        ) : null}
        <Button title="Delete" variant="danger" style={{ flex: 1 }} onClick={confirmDelete} />
      </Row>
    </Page>
  );
}
