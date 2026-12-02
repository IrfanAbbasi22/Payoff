import { router, Stack as RouterStack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { Activity } from '../../../db/repositories/activities';
import { InstallmentItem } from '../../../features/InstallmentItem';
import { categoryLabel, repaidShare } from '../../../features/LoanCard';
import { useActivities } from '../../../features/useActivities';
import { useExport } from '../../../features/useExport';
import { formatDate, formatINR, formatMonths, formatPercentBp } from '../../../lib/format';
import { scheduleCsv } from '../../../lib/reports';
import { shareCsv } from '../../../platform/files';
import { CLOSURE_LABEL, deleteLoan, markPastEmisPaid, reopenLoan, setArchived } from '../../../services';
import { mutate, useAppStore, useLoanState } from '../../../stores/appStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Divider,
  EmptyState,
  Icon,
  KeyValue,
  LegendItem,
  ListRow,
  ProgressBar,
  Row,
  Screen,
  SectionHeader,
  StackedBar,
  Stack,
  Text,
  space,
  useColors,
  type IconName,
} from '../../../ui';
import { Alert } from '../../../platform/alert';

const ACTIVITY_ICON: Partial<Record<Activity['kind'], IconName>> = {
  loan_created: 'flag-outline',
  emi_paid: 'checkmark-circle-outline',
  emi_partial: 'ellipse-outline',
  payment_edited: 'create-outline',
  payment_deleted: 'trash-outline',
  prepayment: 'trending-down-outline',
  prepayment_edited: 'create-outline',
  prepayment_deleted: 'trash-outline',
  balance_adjusted: 'swap-vertical-outline',
  balance_adjustment_removed: 'trash-outline',
  terms_changed: 'repeat-outline',
  terms_change_removed: 'trash-outline',
  emi_changed: 'repeat-outline',
  loan_closed: 'checkmark-done-outline',
  loan_reopened: 'refresh-outline',
  loan_archived: 'archive-outline',
};

export default function LoanDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLoanState(id);
  const asOf = useAppStore((s) => s.asOf);
  const activities = useActivities(id);
  const c = useColors();
  const [showAssumptions, setShowAssumptions] = useState(false);
  const { busy, run } = useExport();

  if (!state) return <EmptyState icon="alert-circle-outline" title="Loan not found" body="It may have been deleted." />;
  const { loan, snapshot } = state;
  const t = snapshot.totals;
  const upcoming = snapshot.schedule.filter((r) => r.status !== 'paid').slice(0, 3);
  const mismatch = snapshot.warnings.find((w) => w.code === 'EMI_TERMS_MISMATCH');
  const active = loan.status === 'active';
  const unrecorded = snapshot.schedule.filter((r) => r.dueDate <= asOf && r.paidAmount === 0 && r.emi > 0);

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

  const prepayments = [...state.facts.prepayments].reverse();

  const confirmDelete = () =>
    Alert.alert('Delete this loan?', `${loan.name} and all its payments will be permanently removed. Archive it instead to keep the history.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void mutate((ctx) => deleteLoan(ctx, loan.id)).then(() => router.back());
        },
      },
    ]);

  return (
    <Screen>
      <RouterStack.Screen
        options={{
          title: loan.name,
          headerRight: () => (
            <Pressable onPress={() => router.push(`/loan/${loan.id}/edit`)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Edit loan">
              <Text variant="bodyStrong" color="primary">
                Edit
              </Text>
            </Pressable>
          ),
        }}
      />

      {/* Overview */}
      <Card>
        <Stack gap={space.md}>
          <Row justify="space-between">
            <Text variant="label" color="textMuted">
              {loan.lender} · {categoryLabel(loan.category)}
            </Text>
            {loan.status !== 'active' ? <Badge label={loan.status === 'closed' ? 'Closed' : 'Archived'} /> : null}
          </Row>
          <Stack gap={2}>
            <Text variant="caption" color="textMuted">
              Outstanding principal
            </Text>
            <Text variant="display" numeric>
              {formatINR(snapshot.outstanding)}
            </Text>
            <Text variant="caption" color="textFaint">
              {snapshot.lastLenderCheckpoint
                ? `Lender-confirmed ${formatINR(snapshot.lastLenderCheckpoint.balance)} on ${formatDate(snapshot.lastLenderCheckpoint.date)}; later figures estimated`
                : 'Calculated from your records'}
            </Text>
          </Stack>
          <ProgressBar value={repaidShare(state)} />
          <Divider />
          <KeyValue label="Monthly EMI" value={formatINR(snapshot.currentEmi || loan.emi)} />
          <KeyValue label="Interest rate" value={`${formatPercentBp(loan.annualRate)} ${loan.interestType === 'flat' ? 'flat' : 'reducing'}`} />
          <KeyValue label="Original loan amount" value={formatINR(loan.originalAmount)} />
          <KeyValue label="Start date" value={formatDate(loan.startDate)} />
          <KeyValue label="Estimated end date" value={snapshot.projectedCloseDate ? formatDate(snapshot.projectedCloseDate) : '—'} />
          <KeyValue label="Remaining" value={`${snapshot.remainingInstallments} EMIs · ${formatMonths(snapshot.remainingInstallments)}`} />
          <KeyValue label="EMI date" value={`${ordinal(loan.emiDay)} of every month`} />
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
              Once your lender confirms (NOC / closure letter), mark the loan closed to stop reminders.
            </Text>
            <Button title="Close loan" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => router.push(`/loan/${loan.id}/close`)} />
          </Stack>
        </Callout>
      ) : null}

      {active && unrecorded.length > 1 ? (
        <Callout tone="info" title={`${unrecorded.length} past EMIs aren't recorded yet`}>
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              If they were paid on time (e.g. auto-debit), record them all at once.
            </Text>
            <Button title={`Mark ${unrecorded.length} as paid`} size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={confirmBackfill} />
          </Stack>
        </Callout>
      ) : null}

      {active ? (
        <Stack gap={space.sm}>
          <Button title="Record EMI payment" onPress={() => router.push({ pathname: '/payment/new', params: { loanId: loan.id } })} />
          <Row gap={space.sm}>
            <Button
              title="Prepay"
              variant="secondary"
              style={{ flex: 1 }}
              disabled={snapshot.outstanding === 0}
              onPress={() => router.push({ pathname: '/prepayment/new', params: { loanId: loan.id } })}
            />
            <Button title="Schedule" variant="secondary" style={{ flex: 1 }} onPress={() => router.push(`/loan/${loan.id}/schedule`)} />
          </Row>
        </Stack>
      ) : (
        <Button title="View schedule" variant="secondary" onPress={() => router.push(`/loan/${loan.id}/schedule`)} />
      )}

      {upcoming.length > 0 && active ? (
        <>
          <SectionHeader title="Next EMIs" />
          <Card>
            {upcoming.map((r, i) => (
              <View key={r.seq}>
                {i > 0 ? <Divider /> : null}
                <InstallmentItem loanId={loan.id} loanName={loan.name} row={r} asOf={asOf} showLoan={false} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {/* Repayment progress */}
      <SectionHeader title="Repayment progress" />
      <Card>
        <Stack gap={space.md}>
          <StackedBar
            parts={[
              { value: t.principalRepaid, color: c.primary },
              { value: snapshot.outstanding, color: c.borderStrong },
            ]}
          />
          <LegendItem color={c.primary} label="Principal repaid" value={formatINR(t.principalRepaid)} />
          <LegendItem color={c.borderStrong} label="Principal remaining" value={formatINR(snapshot.outstanding)} />
          <Divider />
          <KeyValue label="Total paid (EMIs + prepayments)" value={formatINR(t.repaid)} />
          <KeyValue label="Interest paid" value={formatINR(t.interestPaid)} />
          <KeyValue label="Prepayments" value={formatINR(t.prepaid)} />
          <KeyValue label="Fees and charges" value={formatINR(t.feesPaid)} />
          <KeyValue label="Interest still to pay (est.)" value={formatINR(t.interestRemaining)} />
          <KeyValue label="Total interest over the loan (est.)" value={formatINR(t.totalInterest)} />
          <KeyValue label="Interest saved by prepaying (est.)" value={formatINR(t.interestSaved)} valueColor="success" />
        </Stack>
      </Card>

      {prepayments.length > 0 ? (
        <>
          <SectionHeader title="Prepayments" />
          <Card padded={false} style={{ paddingHorizontal: space.md }}>
            {prepayments.map((p, i) => {
              const e = snapshot.prepaymentEffects.find((x) => x.prepaymentId === p.id);
              return (
                <View key={p.id}>
                  {i > 0 ? <Divider /> : null}
                  <ListRow
                    title={formatINR(p.amount)}
                    subtitle={`${formatDate(p.effectiveDate)} · ${p.strategy === 'reduce_emi' ? 'Reduce EMI' : 'Reduce tenure'}`}
                    onPress={() => router.push(`/prepayment/${p.id}`)}
                    right={
                      e && e.interestSaved > 0 ? (
                        <Text variant="label" color="success" numeric>
                          saves {formatINR(e.interestSaved, { decimals: 'never' })}
                        </Text>
                      ) : undefined
                    }
                  />
                </View>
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
                <Icon name={ACTIVITY_ICON[a.kind] ?? 'ellipse-outline'} size={18} color="textMuted" />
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

      <Pressable onPress={() => setShowAssumptions((s) => !s)} accessibilityRole="button">
        <Text variant="label" color="primary">
          {showAssumptions ? 'Hide' : 'How this is calculated'}
        </Text>
      </Pressable>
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
      <Card padded={false} style={{ paddingHorizontal: space.md }}>
        {active ? (
          <>
            <ListRow title="Lender shows a different balance" subtitle="Correct the outstanding to match your lender" onPress={() => router.push(`/loan/${loan.id}/correct`)} />
            <Divider />
            <ListRow title="Rate or EMI changed" subtitle="Floating rate change or renegotiated EMI" onPress={() => router.push({ pathname: '/loan/[id]/correct', params: { id: loan.id, tab: 'terms' } })} />
            <Divider />
            <ListRow title="Close loan" subtitle="Paid off, foreclosed or settled" onPress={() => router.push(`/loan/${loan.id}/close`)} />
            <Divider />
          </>
        ) : null}
        {loan.status === 'closed' ? (
          <>
            <ListRow title="Reopen loan" subtitle="If it was closed by mistake" onPress={confirmReopen} />
            <Divider />
          </>
        ) : null}
        <ListRow
          title={busy === 'schedule' ? 'Preparing…' : 'Export schedule (CSV)'}
          subtitle="Full amortization table for a spreadsheet"
          onPress={() => void run('schedule', () => shareCsv(`${loan.name.replace(/[^\w-]+/g, '-')}-schedule.csv`, scheduleCsv(state)))}
        />
      </Card>

      <Row gap={space.sm}>
        {loan.status !== 'closed' ? (
          <Button
            title={loan.status === 'archived' ? 'Restore' : 'Archive'}
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => void mutate((ctx) => setArchived(ctx, loan.id, loan.status !== 'archived'))}
          />
        ) : null}
        <Button title="Delete" variant="danger" style={{ flex: 1 }} onPress={confirmDelete} />
      </Row>
    </Screen>
  );
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
