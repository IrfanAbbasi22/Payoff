'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';

import { to } from '@/config/routes';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { clearsBy } from '@/lib/engine/targets';
import { DepositDots, DotsLegend } from '@/features/targets/components/DepositDots';
import { PeriodPanel, ExtraForm } from '@/features/targets/components/PeriodPanel';
import { ProgressChart } from '@/features/targets/components/ProgressChart';
import { ScheduleTable } from '@/features/targets/components/ScheduleTable';
import { useOptimisticTarget } from '@/features/targets/hooks/useOptimisticTarget';
import {
  addExtra,
  clearPeriod,
  deleteExtra,
  deleteTarget,
  markMissed,
  markPaid,
  markSkipped,
  pauseTarget,
  resumeTarget,
  setTargetArchived,
} from '@/features/targets/services/targetsService';
import { MISSED_RULE_LABELS, planLine, strategyLabel, TARGET_STATUS_BADGE, trackLine } from '@/features/targets/utils/targets';
import type { ISODate } from '@/types/domain';
import type { Target, TargetDeposit, TargetPause, TargetPayout } from '@/types/targets';
import { formatDate, formatINR, pluralize } from '@/utils/format';
import {
  Alert,
  Amount,
  Badge,
  Button,
  Callout,
  Card,
  Divider,
  EmptyState,
  KeyValue,
  ListRow,
  NotesBlock,
  Row,
  SectionHeader,
  Stack,
  Text,
  Toast,
  space,
} from '@/components/ui';

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/** The debt a target saves for, with what is left on it. */
function useLinkedDebt(t: Target | undefined): { name: string; left: number; href: string } | null {
  const dues = useAppStore((s) => s.dues);
  const loans = useAppStore((s) => s.loans);
  if (!t) return null;
  if (t.allocDueId) {
    const d = [...dues.summary.byMe.items, ...dues.summary.settled].find((x) => x.due.id === t.allocDueId);
    return d ? { name: d.due.personName, left: d.left, href: to.due(d.due.id) } : null;
  }
  if (t.allocLoanId) {
    const l = loans.find((x) => x.loan.id === t.allocLoanId);
    return l ? { name: l.loan.name, left: l.snapshot.outstanding, href: to.loan(l.loan.id) } : null;
  }
  return null;
}

export default function TargetScreen() {
  const id = useParam('id');
  const state = useAppStore((s) => s.targets);
  const asOf = useAppStore((s) => s.asOf);
  const target = state.targets.find((t) => t.id === id);
  const deposits = useMemo(() => state.deposits.filter((d) => d.targetId === id), [state.deposits, id]);
  const pauses = useMemo(() => state.pauses.filter((d) => d.targetId === id), [state.pauses, id]);
  const payouts = useMemo(() => state.payouts.filter((d) => d.targetId === id), [state.payouts, id]);
  if (!target) {
    return (
      <Page title="Savings targets" back={to.targets}>
        <EmptyState icon="alert-circle" title="Not found" body="It may have been deleted." />
      </Page>
    );
  }
  return <TargetDetail target={target} deposits={deposits} pauses={pauses} payouts={payouts} asOf={asOf} />;
}

function TargetDetail({ target, deposits, pauses, payouts, asOf }: {
  target: Target;
  deposits: TargetDeposit[];
  pauses: TargetPause[];
  payouts: TargetPayout[];
  asOf: ISODate;
}) {
  const nav = useNav();
  const [open, setOpen] = useState<number | 'extra' | null>(null);
  const debt = useLinkedDebt(target);
  const save = useCallback((seq: number) => mutate((ctx) => markPaid(ctx, target.id, seq)), [target.id]);
  const onError = useCallback((e: unknown) => Toast.error(`Not saved: ${errorText(e)}`), []);
  const { summary: s, saving, markPaid: payNow } = useOptimisticTarget({ target, deposits, pauses, payouts, asOf, save, onError });

  const act = (fn: () => Promise<unknown>, done?: string) =>
    void fn().then(
      () => (done ? Toast.show(done) : undefined),
      (e: unknown) => Toast.error(errorText(e)),
    );
  const archived = s.status === 'archived';
  const badge = TARGET_STATUS_BADGE[s.status];
  const opened = typeof open === 'number' ? s.periods.find((p) => p.seq === open) : undefined;
  const clears = debt && debt.left > 0 ? clearsBy(s, debt.left, asOf) : null;

  const confirmArchive = () =>
    Alert.alert('Archive this target?', 'It leaves the totals and stops counting days. Every deposit is kept, and you can restore it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Archive', onPress: () => act(() => mutate((ctx) => setTargetArchived(ctx, target.id, true)), 'Archived') },
    ]);
  const confirmDelete = () =>
    Alert.alert('Delete this target for good?', 'Its deposits and pauses are removed too. Money already sent to a debt stays on that debt.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deleteTarget(ctx, target.id)).then(() => nav.replace(to.targets), (e: unknown) => Toast.error(errorText(e))) },
    ]);

  return (
    <Page title={target.name} back={to.targets} actions={<HeaderAction label="Edit" ariaLabel="Edit target" onClick={() => nav.push(to.editTarget(target.id))} />}>
      <section className="hero" aria-label="Saved">
        <Stack gap={6}>
          <Row justify="space-between" gap={space.md}>
            <Text variant="label" color="onHeroMuted">
              {target.accountLabel ? `Saved in ${target.accountLabel}` : 'Saved'}
            </Text>
            <Badge label={badge.label} fg={badge.fg} bg={badge.bg} icon={badge.icon} />
          </Row>
          <Amount paise={s.saved} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted" numeric>
            {`of ${formatINR(s.total)}. ${s.paidCount} of ${s.count} paid. ${trackLine(s.behind)}.`}
          </Text>
          <div className="hero-rows">
            <DepositDots periods={s.periods} frequency={target.frequency} />
            <Row justify="space-between" gap={space.md} wrap>
              <Text variant="label" color="onHero" numeric>
                {s.projectedDate ? `Done by ${formatDate(s.projectedDate, 'd MMM yyyy')}` : `Short by ${formatINR(s.shortBy)} at this pace`}
              </Text>
              <Text variant="label" color="onHeroMuted" numeric>
                {s.streak > 0 ? `${pluralize(s.streak, 'deposit')} in a row` : 'No streak yet'}
              </Text>
            </Row>
          </div>
        </Stack>
      </section>
      <DotsLegend />

      {debt && clears ? (
        <Callout tone="info" icon="flag">
          <Text variant="label">
            {`This target clears ${debt.name} (${formatINR(debt.left)} left) by ${formatDate(clears, 'd MMM yyyy')}.`}{' '}
            <Link href={debt.href}>Open</Link>
          </Text>
        </Callout>
      ) : null}

      {!archived ? (
        <Stack gap={space.sm}>
          {s.next && s.status !== 'paused' ? (
            <Button
              title={`Mark paid: ${formatINR(s.next.planned)} for deposit ${s.next.seq}`}
              loading={saving.has(s.next.seq)}
              onClick={() => void payNow(s.next!.seq)}
            />
          ) : null}
          <div className="two-col" style={{ gap: space.sm }}>
            <Button title="Add extra deposit" variant="secondary" onClick={() => setOpen(open === 'extra' ? null : 'extra')} />
            {s.status === 'paused' ? (
              <Button title="Resume" variant="secondary" onClick={() => act(() => mutate((ctx) => resumeTarget(ctx, target.id)), 'Resumed. Later deposits moved on.')} />
            ) : (
              <Button title="Pause" variant="secondary" disabled={!s.next} onClick={() => act(() => mutate((ctx) => pauseTarget(ctx, target.id)), 'Paused')} />
            )}
          </div>
          {debt ? (
            <Link href={to.newPayout({ targetId: target.id })} className="btn btn-secondary">
              {`Send money to ${debt.name}`}
            </Link>
          ) : null}
          {open === 'extra' ? (
            <ExtraForm today={asOf} onClose={() => setOpen(null)} onSave={(input) => mutate((ctx) => addExtra(ctx, target.id, input)).then(() => Toast.show('Deposit added'))} />
          ) : null}
        </Stack>
      ) : (
        <Callout tone="info" icon="archive" title="Archived">
          <Row gap={space.sm} wrap>
            <Button title="Restore" size="sm" variant="secondary" onClick={() => act(() => mutate((ctx) => setTargetArchived(ctx, target.id, false)), 'Restored')} />
            <Button title="Delete" size="sm" variant="danger" onClick={confirmDelete} />
          </Row>
        </Callout>
      )}

      {opened ? (
        <PeriodPanel
          key={opened.seq}
          period={opened}
          today={asOf}
          missedRule={target.missedRule}
          onClose={() => setOpen(null)}
          actions={{
            pay: (input) => mutate((ctx) => markPaid(ctx, target.id, opened.seq, input)),
            miss: () => mutate((ctx) => markMissed(ctx, target.id, opened.seq)),
            skip: () => mutate((ctx) => markSkipped(ctx, target.id, opened.seq)),
            clear: () => mutate((ctx) => clearPeriod(ctx, target.id, opened.seq)),
          }}
        />
      ) : null}

      <SectionHeader title="Schedule" />
      <Card padded={false}>
        <ScheduleTable
          periods={s.periods}
          currentSeq={s.next?.seq}
          onOpen={(seq) => (archived ? undefined : setOpen(seq))}
          onPay={archived ? undefined : (seq) => void payNow(seq)}
          saving={saving}
        />
      </Card>

      <SectionHeader title="Planned and saved" />
      <Card>
        <ProgressChart s={s} asOf={asOf} />
      </Card>

      {s.extras.length > 0 ? (
        <>
          <SectionHeader title="Extra deposits" />
          <Card list>
            {s.extras.map((x, i) => (
              <div key={x.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  title={x.source ?? 'Extra deposit'}
                  subtitle={formatDate(x.paidOn)}
                  right={
                    <Row gap={space.sm}>
                      <Text numeric>{formatINR(x.amount)}</Text>
                      {!archived ? (
                        <Button
                          title="Remove"
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${formatINR(x.amount)} from ${x.source ?? 'extra deposit'}`}
                          onClick={() =>
                            Alert.alert('Remove this deposit?', undefined, [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'Remove', style: 'destructive', onPress: () => act(() => mutate((ctx) => deleteExtra(ctx, x.id)), 'Removed') },
                            ])
                          }
                        />
                      ) : null}
                    </Row>
                  }
                />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      {s.payouts.length > 0 ? (
        <>
          <SectionHeader title="Money sent" />
          <Card list>
            {s.payouts.map((p, i) => (
              <div key={p.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow title={`To ${debt?.name ?? 'a debt'}`} subtitle={p.note ?? formatDate(p.paidOn)} right={<Text numeric>{formatINR(p.amount)}</Text>} />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="About this target" />
      <Card>
        <KeyValue label="Plan" value={strategyLabel(target.kind)} />
        <KeyValue label="Deposits" value={planLine(target)} />
        <KeyValue label="Starts" value={formatDate(target.startDate)} />
        <KeyValue label="Last deposit" value={formatDate(s.endDate)} />
        <KeyValue label="If one is missed" value={MISSED_RULE_LABELS[target.missedRule].label} />
        {s.paidOut > 0 ? <KeyValue label="Sent to debts" value={formatINR(s.paidOut)} /> : null}
        {s.paidOut > 0 ? <KeyValue label="Still available" value={formatINR(s.available)} /> : null}
        {target.notes ? <NotesBlock value={target.notes} /> : null}
      </Card>

      {!archived ? <Button title="Archive target" variant="ghost" onClick={confirmArchive} /> : null}
    </Page>
  );
}
