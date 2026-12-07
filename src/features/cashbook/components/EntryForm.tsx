'use client';

import { useState } from 'react';

import { ServiceError } from '@/lib/serviceContext';
import type { CashKind } from '@/types/cashbook';
import { parseAmount } from '@/utils/parse';
import { Button, Callout, ChipSelect, DateField, MoneyField, Stack, TextField, space } from '@/components/ui';
import type { EntryFields } from '../schemas/cashbookSchemas';

export interface EntryFormValues {
  kind: CashKind;
  amount: string;
  entryDate: string;
  label: string;
  note: string;
}

/**
 * Takings or an expense. Expenses need a label; the business's most-used
 * labels are offered as quick picks. Takings can carry a note ("UPI").
 */
export function EntryForm({ initial, labels, today, submitLabel, onSubmit, onDelete }: {
  initial: EntryFormValues;
  /** Expense labels used before in this business, most used first. */
  labels: string[];
  today: string;
  submitLabel: string;
  onSubmit: (fields: EntryFields) => Promise<void>;
  onDelete?: () => void;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<EntryFormValues>) => setV((s) => ({ ...s, ...patch }));
  const out = v.kind === 'out';

  const submit = async () => {
    setErrors({});
    setFormError(null);
    const rupees = parseAmount(v.amount);
    if (rupees === null || rupees <= 0) {
      setErrors({ amount: 'Enter the amount in ₹' });
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        kind: v.kind,
        amount: Math.round(rupees * 100),
        entryDate: v.entryDate,
        label: out ? v.label : null,
        note: v.note.trim() ? v.note : null,
      });
    } catch (e) {
      if (e instanceof ServiceError) {
        setErrors(e.fields);
        if (Object.keys(e.fields).length === 0) setFormError(e.message);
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
      <ChipSelect
        label="This is"
        value={v.kind}
        onChange={(kind) => set({ kind })}
        options={[
          { value: 'in', label: 'Takings' },
          { value: 'out', label: 'Expense' },
        ]}
      />
      <MoneyField label="Amount" value={v.amount} onChangeText={(amount) => set({ amount })} error={errors.amount} />
      <DateField label="Date" value={v.entryDate} onChange={(entryDate) => set({ entryDate })} maximumDate={today} error={errors.entryDate} />
      {out ? (
        <Stack gap={space.sm}>
          <TextField label="What for" placeholder="e.g. Food, Cab, CC bill" value={v.label} onChangeText={(label) => set({ label })} error={errors.label} autoCapitalize="sentences" />
          {labels.length > 0 ? (
            <ChipSelect value={labels.includes(v.label) ? v.label : null} onChange={(label) => set({ label })} options={labels.map((l) => ({ value: l, label: l }))} />
          ) : null}
        </Stack>
      ) : null}
      <TextField
        label="Note (optional)"
        placeholder={out ? 'Anything to remember' : 'e.g. UPI, cash'}
        value={v.note}
        onChangeText={(note) => set({ note })}
        error={errors.note}
        autoCapitalize="sentences"
      />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={saving} />
      {onDelete ? <Button title="Delete" variant="ghost" onClick={onDelete} /> : null}
    </form>
  );
}
