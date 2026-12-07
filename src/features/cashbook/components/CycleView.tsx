'use client';

import { format } from 'date-fns';
import Link from 'next/link';
import { useState } from 'react';

import { to } from '@/config/routes';
import { mutate } from '@/hooks/useAppStore';
import { addDays } from '@/lib/engine/dates';
import { shareText } from '@/lib/files';
import { ServiceError } from '@/lib/serviceContext';
import type { CashbookState, CashEntry, CycleSummary } from '@/types/cashbook';
import type { ISODate } from '@/types/domain';
import { formatDate, formatINR } from '@/utils/format';
import { Amount, Badge, Button, Callout, Card, DateField, Divider, KeyValue, LinkButton, ListRow, Row, Stack, Text, TextField, space } from '@/components/ui';
import { closeCycle, reopenCycle, updateCycle } from '../services/cashbookService';
import { countedAt, cycleRange, overrideAfterEdit, summaryText } from '../utils/cashbook';
import { OpeningInput, openingFromPaise, openingToPaise, type OpeningValue } from './OpeningInput';

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

function EntryRow({ e }: { e: CashEntry }) {
  const date = formatDate(e.entryDate, 'd MMM');
  const title = e.kind === 'out' ? (e.label ?? 'Expense') : (e.note ?? date);
  const subtitle = e.kind === 'out' ? [date, e.note].filter(Boolean).join(', ') : e.note ? date : undefined;
  return (
    <ListRow
      href={to.entry(e.id)}
      title={title}
      subtitle={subtitle}
      right={
        <Text variant="bodyStrong" numeric>
          {formatINR(e.amount)}
        </Text>
      }
    />
  );
}

function EntryList({ title, total, entries }: { title: string; total: number; entries: CashEntry[] }) {
  return (
    <Card list>
      <Row justify="space-between" gap={space.md} style={{ padding: '12px 0 4px' }}>
        <Text variant="heading">{title}</Text>
        <Text variant="heading" numeric>
          {formatINR(total)}
        </Text>
      </Row>
      {entries.length === 0 ? (
        <Text color="textMuted" style={{ display: 'block', padding: '8px 0 12px' }}>
          Nothing recorded yet.
        </Text>
      ) : (
        entries.map((e) => (
          <div key={e.id}>
            <Divider />
            <EntryRow e={e} />
          </div>
        ))
      )}
    </Card>
  );
}

/** Change a cycle's start date and opening balance, or go back to the carried balance. */
function OpeningEditor({ summary, onDone }: { summary: CycleSummary; onDone: () => void }) {
  const [openedOn, setOpenedOn] = useState<string>(summary.cycle.openedOn);
  const [opening, setOpening] = useState<OpeningValue>(openingFromPaise(summary.opening));
  const [error, setError] = useState<string | null>(null);
  const save = async (override: number | null) => {
    setError(null);
    try {
      await mutate((ctx) => updateCycle(ctx, summary.cycle.id, { openedOn, openingOverride: override }));
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Card>
      <Stack gap={space.md}>
        <DateField label="Starts on" value={openedOn} onChange={setOpenedOn} />
        <OpeningInput label="Opening balance" value={opening} onChange={setOpening} />
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm} wrap>
          <Button
            title="Save"
            size="sm"
            onClick={() => {
              const paise = openingToPaise(opening);
              if (paise === null) setError('Enter the opening balance in ₹');
              else void save(overrideAfterEdit(summary, paise));
            }}
          />
          {summary.carried ? null : <Button title="Use carried balance" size="sm" variant="secondary" onClick={() => void save(null)} />}
          <Button title="Cancel" size="sm" variant="ghost" onClick={onDone} />
        </Row>
      </Stack>
    </Card>
  );
}

/** Record the cash count: close the cycle at a date and time and start the next one. */
function CountCash({ summary, onDone }: { summary: CycleSummary; onDone: () => void }) {
  const now = new Date();
  const [date, setDate] = useState(format(now, 'yyyy-MM-dd'));
  const [time, setTime] = useState(format(now, 'HH:mm'));
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setError(null);
    const at = new Date(`${date}T${time || '00:00'}`);
    if (Number.isNaN(at.getTime())) {
      setError('Enter when the cash was counted');
      return;
    }
    try {
      await mutate((ctx) => closeCycle(ctx, summary.cycle.id, at.toISOString()));
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const nextStart = /^\d{4}-\d{2}-\d{2}$/.test(date) ? formatDate(addDays(date as ISODate, 1), 'd MMM') : null;
  return (
    <Card>
      <Stack gap={space.md}>
        <Text variant="heading">Count cash</Text>
        <Text color="textMuted">
          {`This cycle closes with ${formatINR(summary.available)}${summary.available < 0 ? ' short' : ' available'}.`}
          {nextStart ? ` The next cycle starts on ${nextStart} with that balance.` : ''}
        </Text>
        <div className="two-col">
          <DateField label="Counted on" value={date} onChange={setDate} />
          <TextField label="At" type="time" value={time} onChangeText={setTime} />
        </div>
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm}>
          <Button title="Close this cycle" size="sm" onClick={() => void confirm()} />
          <Button title="Cancel" size="sm" variant="ghost" onClick={onDone} />
        </Row>
      </Stack>
    </Card>
  );
}

/**
 * One cycle of a cash book, laid out like the handwritten notes: what's
 * available, the opening balance, then takings and expenses with their totals.
 */
export function CycleView({ book, summary }: { book: CashbookState; summary: CycleSummary }) {
  const [editing, setEditing] = useState<'opening' | 'count' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const index = book.cycles.findIndex((c) => c.cycle.id === summary.cycle.id);
  const isCurrent = book.current.cycle.id === summary.cycle.id;
  const open = summary.cycle.closedAt === null;
  const next = book.cycles[index + 1];
  const canReopen =
    !open && index === book.cycles.length - 2 && next !== undefined && next.cycle.closedAt === null && next.entries.length === 0 && next.carried;
  const ins = summary.entries.filter((e) => e.kind === 'in');
  const outs = summary.entries.filter((e) => e.kind === 'out');
  const counted = countedAt(summary);

  const share = async () => {
    setNotice(null);
    try {
      const result = await shareText(book.business.name, summaryText(book.business.name, summary));
      if (result === 'copied') setNotice('Summary copied. Paste it into WhatsApp or anywhere else.');
    } catch {
      setNotice('Could not share or copy the summary on this device.');
    }
  };

  const reopen = async () => {
    try {
      await mutate((ctx) => reopenCycle(ctx, summary.cycle.id));
    } catch (e) {
      setNotice(e instanceof ServiceError ? e.message : errorText(e));
    }
  };

  return (
    <Stack gap={space.lg}>
      <section className="hero" aria-label="Available in this cycle">
        <Stack gap={6}>
          <Row justify="space-between" gap={space.md}>
            <Text variant="label" color="onHeroMuted">
              {cycleRange(summary)}
            </Text>
            {open && !isCurrent ? <Badge label="Not counted" /> : null}
          </Row>
          <Amount paise={summary.available} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted">
            {summary.available < 0
              ? `Short by ${formatINR(-summary.available)}.`
              : open
                ? 'Available so far in this cycle.'
                : `Available when the cash was counted on ${counted}.`}
          </Text>
        </Stack>
      </section>

      <Card>
        <KeyValue label={summary.carried ? 'Opening, carried' : 'Opening, set by you'} value={formatINR(summary.opening)} />
        <KeyValue label="Takings" value={formatINR(summary.totalIn)} />
        <KeyValue label="Expenses" value={formatINR(summary.totalOut)} />
        <Row gap={space.lg} style={{ paddingTop: 8 }}>
          <LinkButton onClick={() => setEditing(editing === 'opening' ? null : 'opening')}>Change opening</LinkButton>
          <LinkButton onClick={() => void share()}>Share summary</LinkButton>
        </Row>
      </Card>
      {notice ? <Callout tone="info">{notice}</Callout> : null}
      {editing === 'opening' ? <OpeningEditor summary={summary} onDone={() => setEditing(null)} /> : null}

      {open ? (
        <Stack gap={space.sm}>
          <div className="two-col" style={{ gap: space.sm }}>
            <Link href={to.newEntry({ cycleId: summary.cycle.id, kind: 'in' })} className="btn btn-primary">
              Add takings
            </Link>
            <Link href={to.newEntry({ cycleId: summary.cycle.id, kind: 'out' })} className="btn btn-secondary">
              Add expense
            </Link>
          </div>
          {editing === 'count' ? (
            <CountCash summary={summary} onDone={() => setEditing(null)} />
          ) : (
            <Button title="Count cash" variant="secondary" onClick={() => setEditing('count')} />
          )}
        </Stack>
      ) : null}

      <EntryList title="Takings" total={summary.totalIn} entries={ins} />
      <EntryList title="Expenses" total={summary.totalOut} entries={outs} />

      {canReopen ? (
        <Callout tone="info" title="Counted by mistake?">
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              The next cycle is still empty, so this one can be reopened.
            </Text>
            <Button title="Reopen this cycle" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onClick={() => void reopen()} />
          </Stack>
        </Callout>
      ) : null}
    </Stack>
  );
}
