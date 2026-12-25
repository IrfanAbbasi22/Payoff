'use client';

import { useState } from 'react';

import { ServiceError } from '@/lib/serviceContext';
import type { MissedRule, TargetPeriod } from '@/types/targets';
import { formatDate, formatINR } from '@/utils/format';
import { parseAmount } from '@/utils/parse';
import { Button, Callout, Card, DateField, MoneyField, Row, Stack, Text, TextField, space } from '@/components/ui';
import { MISSED_RULE_LABELS, periodStatusLabel } from '../utils/targets';

export interface PeriodActions {
  pay: (input: { amount: number; paidOn: string }) => Promise<void>;
  miss: () => Promise<void>;
  skip: () => Promise<void>;
  clear: () => Promise<void>;
}

/** One deposit opened from the schedule: record what was paid (any amount), or mark it missed or skipped, or undo. */
export function PeriodPanel({ period, today, missedRule, actions, onClose }: {
  period: TargetPeriod;
  today: string;
  missedRule: MissedRule;
  actions: PeriodActions;
  onClose: () => void;
}) {
  const recorded = period.status !== 'pending';
  const [amount, setAmount] = useState(String((period.actual || period.planned) / 100));
  const [paidOn, setPaidOn] = useState<string>(period.paidOn ?? today);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setErrors({});
    setBusy(true);
    try {
      await fn();
      onClose();
    } catch (e) {
      if (e instanceof ServiceError) setErrors(e.fields);
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    const n = parseAmount(amount);
    if (n === null || n <= 0) {
      setErrors({ amount: 'Enter the amount in ₹' });
      return;
    }
    void run(() => actions.pay({ amount: Math.round(n * 100), paidOn }));
  };

  return (
    <Card>
      <Stack gap={space.md}>
        <Stack gap={2}>
          <Text variant="heading" as="h2">{`Deposit ${period.seq}`}</Text>
          <Text color="textMuted" numeric>
            {`${formatINR(period.planned)} planned for ${formatDate(period.dueDate)}. ${periodStatusLabel(period)}.`}
          </Text>
        </Stack>
        <form
          className="stack"
          style={{ gap: space.md }}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <MoneyField label="Amount paid" value={amount} onChangeText={setAmount} error={errors.amount} hint="Less than planned counts as part paid" />
          <DateField label="Paid on" value={paidOn} onChange={setPaidOn} maximumDate={today} error={errors.paidOn} />
          {error ? <Callout tone="danger">{error}</Callout> : null}
          <Button type="submit" title={recorded ? 'Save' : 'Mark paid'} loading={busy} />
        </form>
        <div className="two-col" style={{ gap: space.sm }}>
          <Button title="Mark missed" variant="secondary" disabled={busy || period.status === 'missed'} onClick={() => void run(actions.miss)} />
          <Button title="Skip" variant="secondary" disabled={busy || period.status === 'skipped'} onClick={() => void run(actions.skip)} />
        </div>
        <Text variant="caption" color="textMuted">
          {`Missed: ${MISSED_RULE_LABELS[missedRule].about} Skipped: the amount is dropped.`}
        </Text>
        <Row gap={space.sm}>
          {recorded ? <Button title="Clear this deposit" variant="ghost" size="sm" disabled={busy} onClick={() => void run(actions.clear)} /> : null}
          <Button title="Close" variant="ghost" size="sm" onClick={onClose} />
        </Row>
      </Stack>
    </Card>
  );
}

/** A one-off deposit outside the plan (freelance, bonus), tagged with where it came from. */
export function ExtraForm({ today, onSave, onClose }: {
  today: string;
  onSave: (input: { amount: number; paidOn: string; source: string | null; note: string | null }) => Promise<void>;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [source, setSource] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setErrors({});
    setError(null);
    const n = parseAmount(amount);
    if (n === null || n <= 0) {
      setErrors({ amount: 'Enter the amount in ₹' });
      return;
    }
    setBusy(true);
    try {
      await onSave({ amount: Math.round(n * 100), paidOn, source: source.trim() || null, note: null });
      onClose();
    } catch (e) {
      if (e instanceof ServiceError) setErrors(e.fields);
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <form
        className="stack"
        style={{ gap: space.md }}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Text variant="heading" as="h2">
          Extra deposit
        </Text>
        <MoneyField label="Amount" value={amount} onChangeText={setAmount} error={errors.amount} />
        <DateField label="Date" value={paidOn} onChange={setPaidOn} maximumDate={today} error={errors.paidOn} />
        <TextField label="Where it came from (optional)" placeholder="e.g. Freelance, Bonus" value={source} onChangeText={setSource} error={errors.source} autoCapitalize="sentences" />
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <Row gap={space.sm}>
          <Button type="submit" title="Add deposit" size="sm" loading={busy} />
          <Button title="Cancel" size="sm" variant="ghost" onClick={onClose} />
        </Row>
      </form>
    </Card>
  );
}
