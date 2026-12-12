'use client';

import Link from 'next/link';
import { useState } from 'react';

import { to } from '@/config/routes';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { dueStatusLine } from '@/features/dues/components/DueRow';
import { changeDueDate, deleteDue, reopenDue, settleDue } from '@/features/dues/services/duesService';
import type { DueSummary } from '@/types/dues';
import { formatDate, formatINR } from '@/utils/format';
import {
  Alert,
  Amount,
  Button,
  Callout,
  Card,
  DateField,
  Divider,
  EmptyState,
  KeyValue,
  ListRow,
  NotesBlock,
  Row,
  SectionHeader,
  Stack,
  StatusBadge,
  Text,
  TextField,
  space,
} from '@/components/ui';

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

/** Move the settle-by date, with an optional reason kept in the history. */
function ChangeDate({ s, onDone }: { s: DueSummary; onDone: () => void }) {
  const [date, setDate] = useState<string>(s.due.dueOn ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      await mutate((ctx) => changeDueDate(ctx, s.due.id, date, reason));
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Card>
      <Stack gap={space.md}>
        <DateField label="New date" value={date} onChange={setDate} />
        <TextField label="Reason (optional)" placeholder="e.g. Asked for two more weeks" value={reason} onChangeText={setReason} autoCapitalize="sentences" />
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm}>
          <Button title="Save date" size="sm" onClick={() => void save()} />
          <Button title="Cancel" size="sm" variant="ghost" onClick={onDone} />
        </Row>
      </Stack>
    </Card>
  );
}

/** Close a due that won't be paid in full, with a note. */
function Settle({ s, onDone }: { s: DueSummary; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    try {
      await mutate((ctx) => settleDue(ctx, s.due.id, note));
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Card>
      <Stack gap={space.md}>
        <Text color="textMuted">{`${formatINR(s.left)} is still left. Marking it settled closes it, and the rest is shown as forgiven. You can reopen it later.`}</Text>
        <TextField label="Note (optional)" placeholder="e.g. Forgiven, written off" value={note} onChangeText={setNote} autoCapitalize="sentences" />
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm}>
          <Button title="Mark settled" size="sm" onClick={() => void save()} />
          <Button title="Cancel" size="sm" variant="ghost" onClick={onDone} />
        </Row>
      </Stack>
    </Card>
  );
}

export default function DueScreen() {
  const id = useParam('id');
  const dues = useAppStore((s) => s.dues);
  const nav = useNav();
  const [open, setOpen] = useState<'date' | 'settle' | null>(null);
  const { toMe, byMe, settled } = dues.summary;
  const s = [...toMe.items, ...byMe.items, ...settled].find((x) => x.due.id === id);
  if (!s) {
    return (
      <Page title="Dues" back={to.dues}>
        <EmptyState icon="alert-circle" title="Not found" body="It may have been deleted." />
      </Page>
    );
  }
  const { due } = s;
  const toMeDir = due.direction === 'to_me';
  const done = s.status === 'settled';
  const confirmDelete = () =>
    Alert.alert('Delete this for good?', 'Its payments and date history are removed too. Mark it settled instead to keep the record.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deleteDue(ctx, due.id)).then(() => nav.replace(to.dues)) },
    ]);

  return (
    <Page title={due.personName} back={to.dues} actions={<HeaderAction label="Edit" ariaLabel="Edit" onClick={() => nav.push(to.editDue(due.id))} />}>
      <section className="hero" aria-label="What's left">
        <Stack gap={6}>
          <Text variant="label" color="onHeroMuted">
            {due.title}
          </Text>
          <Amount paise={done ? s.paid : s.left} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted">
            {done
              ? `${toMeDir ? 'received' : 'paid'}. ${dueStatusLine(s)}.`
              : `${toMeDir ? 'still to receive' : 'still to pay'}, of ${formatINR(s.total)}. ${dueStatusLine(s)}.`}
          </Text>
        </Stack>
      </section>

      <Card>
        <KeyValue label={toMeDir ? 'Total to receive' : 'Total to pay'} value={formatINR(s.total)} />
        <KeyValue label={toMeDir ? 'Received' : 'Paid'} value={formatINR(s.paid)} />
        {s.forgiven > 0 ? <KeyValue label="Forgiven" value={formatINR(s.forgiven)} /> : <KeyValue label="Left" value={formatINR(s.left)} />}
        <KeyValue label={toMeDir ? 'Given on' : 'Borrowed on'} value={formatDate(due.startedOn)} />
        {due.kind === 'instalments' ? (
          <KeyValue label="Monthly EMI" value={`${formatINR(due.emi ?? 0)}, ${s.emiCount} in all`} />
        ) : (
          <KeyValue label={toMeDir ? 'To be returned by' : 'To pay back by'} value={formatDate(due.dueOn!)} />
        )}
        {due.settleNote ? <KeyValue label="Settled" value={due.settleNote} /> : null}
        {due.notes ? <NotesBlock value={due.notes} /> : null}
      </Card>

      {done ? (
        due.settledOn ? (
          <Button title="Reopen" variant="secondary" onClick={() => void mutate((ctx) => reopenDue(ctx, due.id))} />
        ) : null
      ) : (
        <Stack gap={space.sm}>
          <Link href={to.newDuePayment({ dueId: due.id })} className="btn btn-primary">
            {toMeDir ? 'Record money received' : 'Record money paid'}
          </Link>
          <div className="two-col" style={{ gap: space.sm }}>
            {due.kind === 'one_time' ? (
              <Button title="Change date" variant="secondary" onClick={() => setOpen(open === 'date' ? null : 'date')} />
            ) : null}
            <Button title="Mark settled" variant="secondary" onClick={() => setOpen(open === 'settle' ? null : 'settle')} />
          </div>
          {open === 'date' ? <ChangeDate s={s} onDone={() => setOpen(null)} /> : null}
          {open === 'settle' ? <Settle s={s} onDone={() => setOpen(null)} /> : null}
        </Stack>
      )}

      {due.kind === 'instalments' ? (
        <>
          <SectionHeader title="EMIs" />
          <Card list>
            {s.schedule.map((e, i) => (
              <div key={e.number}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  title={`EMI ${e.number}`}
                  subtitle={e.status === 'partial' || (e.status === 'overdue' && e.paid > 0) ? `${formatDate(e.dueDate)}, ${formatINR(e.paid)} received` : formatDate(e.dueDate)}
                  right={
                    <Row gap={space.sm}>
                      <Text numeric>{formatINR(e.amount)}</Text>
                      {e.status === 'pending' ? null : <StatusBadge status={e.status} pastDue={e.status === 'overdue'} />}
                    </Row>
                  }
                />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      {due.sources.length > 0 ? (
        <>
          <SectionHeader title="Money came from" />
          <Card>
            {due.sources.map((src) => (
              <KeyValue key={src.name} label={src.name} value={formatINR(src.amount)} />
            ))}
          </Card>
        </>
      ) : null}

      {s.changes.length > 0 ? (
        <>
          <SectionHeader title="Date changes" />
          <Card list>
            {s.changes.map((c, i) => (
              <div key={c.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow title={`Was ${formatDate(c.fromDate, 'd MMM')}, moved to ${formatDate(c.toDate, 'd MMM')}`} subtitle={c.reason ?? `Changed on ${formatDate(c.createdAt.slice(0, 10), 'd MMM')}`} />
              </div>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title={toMeDir ? 'Money received' : 'Money paid'} />
      {s.payments.length === 0 ? (
        <Card>
          <Text color="textMuted">Nothing recorded yet.</Text>
        </Card>
      ) : (
        <Card list>
          {s.payments.map((p, i) => (
            <div key={p.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow
                href={to.duePayment(p.id)}
                title={formatDate(p.paidOn)}
                subtitle={p.note ?? undefined}
                right={
                  <Text variant="bodyStrong" numeric>
                    {formatINR(p.amount)}
                  </Text>
                }
              />
            </div>
          ))}
        </Card>
      )}

      <Button title="Delete" variant="ghost" onClick={confirmDelete} />
    </Page>
  );
}
