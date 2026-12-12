'use client';

import { useState } from 'react';

import { addMonthsClamped, isValidISODate, parts } from '@/lib/engine/dates';
import { ServiceError } from '@/lib/serviceContext';
import type { ISODate } from '@/types/domain';
import type { Due, DueDirection, DueKind } from '@/types/dues';
import { formatINR, pluralize } from '@/utils/format';
import { parseAmount, parseInteger } from '@/utils/parse';
import { Button, Callout, ChipSelect, DateField, MoneyField, NotesField, Row, SectionHeader, Stack, TextField, space } from '@/components/ui';
import type { DueInput } from '../schemas/duesSchemas';
import { instalmentDates } from '../utils/dues';

export interface DueFormValues {
  direction: DueDirection;
  kind: DueKind;
  /** Monthly EMIs added part-way: some EMIs were received before. */
  running: boolean;
  personName: string;
  title: string;
  startedOn: string;
  emi: string;
  firstDue: string;
  lastDue: string;
  priorReceived: string;
  amount: string;
  dueOn: string;
  sources: { name: string; amount: string }[];
  notes: string;
}

/** Fields that show their own error message under the input. */
const SHOWN_FIELDS = new Set(['personName', 'title', 'startedOn', 'emi', 'firstDue', 'lastDue', 'priorReceived', 'amount', 'dueOn', 'notes']);

const rupees = (paise: number | null) => (paise === null ? '' : String(paise / 100));
const monthAfter = (date: string) => (isValidISODate(date) ? addMonthsClamped(date as ISODate, 1, parts(date as ISODate).d) : '');

export function emptyDueForm(direction: DueDirection, today: string): DueFormValues {
  return {
    direction,
    kind: direction === 'to_me' ? 'instalments' : 'one_time',
    running: false,
    personName: '',
    title: '',
    startedOn: today,
    emi: '',
    firstDue: monthAfter(today),
    lastDue: '',
    priorReceived: '',
    amount: '',
    dueOn: '',
    sources: [],
    notes: '',
  };
}

export function dueToForm(d: Due): DueFormValues {
  return {
    direction: d.direction,
    kind: d.kind,
    running: d.priorReceived > 0,
    personName: d.personName,
    title: d.title,
    startedOn: d.startedOn,
    emi: rupees(d.emi),
    firstDue: d.firstDue ?? '',
    lastDue: d.lastDue ?? '',
    priorReceived: d.priorReceived > 0 ? String(d.priorReceived) : '',
    amount: rupees(d.amount),
    dueOn: d.dueOn ?? '',
    sources: d.sources.map((s) => ({ name: s.name, amount: rupees(s.amount) })),
    notes: d.notes ?? '',
  };
}

/** The live line under the EMI fields: how many EMIs and the total that will come in. */
function emiSummary(v: DueFormValues): string | null {
  const emi = parseAmount(v.emi);
  if (!emi || !isValidISODate(v.firstDue) || !isValidISODate(v.lastDue) || v.lastDue < v.firstDue) return null;
  let count: number;
  try {
    count = instalmentDates(v.firstDue as ISODate, v.lastDue as ISODate).length;
  } catch {
    return null;
  }
  const paise = Math.round(emi * 100);
  if (!v.running) return `${pluralize(count, 'EMI')} of ${formatINR(paise)}. You'll receive ${formatINR(paise * count)} in all.`;
  const prior = parseInteger(v.priorReceived) ?? 0;
  return `${pluralize(count, 'EMI')} left of ${prior + count}. ${formatINR(paise * count)} still to come, ${formatINR(paise * (prior + count))} in all.`;
}

/** Someone owes the user (monthly EMIs, new or running, or one go), or the user owes someone (one go). */
export function DueForm({ initial, names, lockDirection, submitLabel, onSubmit }: {
  initial: DueFormValues;
  /** Names used before, offered as quick picks. */
  names: string[];
  lockDirection?: boolean;
  submitLabel: string;
  onSubmit: (input: DueInput) => Promise<void>;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<DueFormValues>) => setV((s) => ({ ...s, ...patch }));
  const toMe = v.direction === 'to_me';
  const emis = toMe && v.kind === 'instalments';
  const summary = emis ? emiSummary(v) : null;
  const paise = (s: string) => {
    const n = parseAmount(s);
    return n === null ? null : Math.round(n * 100);
  };

  const submit = async () => {
    setErrors({});
    setFormError(null);
    const input: DueInput = {
      direction: v.direction,
      kind: toMe ? v.kind : 'one_time',
      personName: v.personName,
      title: v.title,
      startedOn: v.startedOn,
      notes: v.notes.trim() ? v.notes : null,
    };
    if (emis) {
      Object.assign(input, { emi: paise(v.emi), firstDue: v.firstDue || null, lastDue: v.lastDue || null, priorReceived: v.running ? (parseInteger(v.priorReceived) ?? 0) : 0 });
    } else {
      const sources = toMe ? v.sources.filter((s) => s.name.trim() || s.amount.trim()).map((s) => ({ name: s.name, amount: paise(s.amount) ?? 0 })) : [];
      Object.assign(input, { amount: paise(v.amount), dueOn: v.dueOn || null, sources });
    }
    setSaving(true);
    try {
      await onSubmit(input);
    } catch (e) {
      if (e instanceof ServiceError) {
        setErrors(e.fields);
        // Errors without a field of their own (sources rows, kind) are shown as a message, so a save never fails silently.
        const keys = Object.keys(e.fields);
        if (keys.length === 0 || keys.some((k) => !SHOWN_FIELDS.has(k))) setFormError(e.message);
      } else setFormError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="stack"
      style={{ gap: space.lg }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {lockDirection ? null : (
        <ChipSelect
          value={v.direction}
          onChange={(direction) => set({ direction, kind: direction === 'by_me' ? 'one_time' : v.kind })}
          options={[
            { value: 'to_me', label: 'They owe me' },
            { value: 'by_me', label: 'I owe them' },
          ]}
        />
      )}
      <Stack gap={space.sm}>
        <TextField label={toMe ? 'Who owes you' : 'Who you owe'} placeholder="Name" value={v.personName} onChangeText={(personName) => set({ personName })} error={errors.personName} autoCapitalize="words" />
        {names.length > 0 ? (
          <ChipSelect value={names.includes(v.personName) ? v.personName : null} onChange={(personName) => set({ personName })} options={names.map((n) => ({ value: n, label: n }))} />
        ) : null}
      </Stack>
      <TextField label="What for" placeholder={toMe ? 'e.g. Mobile, Hospital help' : 'e.g. Borrowed for petrol'} value={v.title} onChangeText={(title) => set({ title })} error={errors.title} autoCapitalize="sentences" />
      <DateField
        label={toMe ? 'Given on' : 'Borrowed on'}
        value={v.startedOn}
        onChange={(startedOn) => set({ startedOn, ...(v.firstDue === monthAfter(v.startedOn) ? { firstDue: monthAfter(startedOn) } : {}) })}
        error={errors.startedOn}
      />

      {toMe ? (
        <ChipSelect
          label="Paid back"
          value={v.kind}
          onChange={(kind) => set({ kind })}
          options={[
            { value: 'instalments', label: 'In monthly EMIs' },
            { value: 'one_time', label: 'In one go' },
          ]}
        />
      ) : null}

      {emis ? (
        <>
          <ChipSelect
            value={v.running ? 'running' : 'new'}
            onChange={(r) => set({ running: r === 'running' })}
            options={[
              { value: 'new', label: 'New' },
              { value: 'running', label: 'Already running' },
            ]}
          />
          <MoneyField label="Monthly EMI" value={v.emi} onChangeText={(emi) => set({ emi })} error={errors.emi} />
          <div className="two-col">
            <DateField label={v.running ? 'Next EMI date' : 'First EMI date'} value={v.firstDue} onChange={(firstDue) => set({ firstDue })} error={errors.firstDue} />
            <DateField label="Last EMI date" value={v.lastDue} onChange={(lastDue) => set({ lastDue })} error={errors.lastDue} />
          </div>
          {v.running ? (
            <TextField label="EMIs already received" inputMode="numeric" placeholder="6" value={v.priorReceived} onChangeText={(priorReceived) => set({ priorReceived })} error={errors.priorReceived} />
          ) : null}
          {summary ? <Callout tone="info">{summary}</Callout> : null}
        </>
      ) : (
        <>
          <MoneyField label="Amount" value={v.amount} onChangeText={(amount) => set({ amount })} error={errors.amount} />
          <DateField label={toMe ? 'To be returned by' : 'To pay back by'} value={v.dueOn} onChange={(dueOn) => set({ dueOn })} error={errors.dueOn} hint="You can change this later; Payoff keeps the history." />
          {toMe ? (
            <>
              <SectionHeader title="Money came from (optional)" />
              {v.sources.map((s, i) => (
                <Row key={i} gap={space.sm} align="flex-end">
                  <div style={{ flex: 1 }}>
                    <TextField
                      label="Whose"
                      placeholder="e.g. Dady"
                      value={s.name}
                      onChangeText={(name) => set({ sources: v.sources.map((x, j) => (j === i ? { ...x, name } : x)) })}
                      autoCapitalize="words"
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <MoneyField label="How much" value={s.amount} onChangeText={(amount) => set({ sources: v.sources.map((x, j) => (j === i ? { ...x, amount } : x)) })} />
                  </div>
                  <Button title="Remove" size="sm" variant="ghost" onClick={() => set({ sources: v.sources.filter((_, j) => j !== i) })} />
                </Row>
              ))}
              <Button title="+ Add who it came from" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onClick={() => set({ sources: [...v.sources, { name: '', amount: '' }] })} />
            </>
          ) : null}
        </>
      )}

      <NotesField label="Notes (optional)" placeholder="What was agreed, who paid what…" value={v.notes} onChangeText={(notes) => set({ notes })} error={errors.notes} />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={saving} />
    </form>
  );
}
