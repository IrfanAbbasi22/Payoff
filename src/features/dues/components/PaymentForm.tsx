'use client';

import { useState } from 'react';

import { ServiceError } from '@/lib/serviceContext';
import { parseAmount } from '@/utils/parse';
import { Button, Callout, DateField, MoneyField, TextField, space } from '@/components/ui';
import type { DuePaymentInput } from '../schemas/duesSchemas';

export interface DuePaymentValues {
  amount: string;
  paidOn: string;
  note: string;
}

/** Money received from someone who owes the user, or paid to someone the user owes. */
export function DuePaymentForm({ initial, today, received, leftHint, submitLabel, onSubmit, onDelete }: {
  initial: DuePaymentValues;
  today: string;
  /** True for money coming in (they owe you), false for money going out. */
  received: boolean;
  leftHint: string;
  submitLabel: string;
  onSubmit: (input: DuePaymentInput) => Promise<void>;
  onDelete?: () => void;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<DuePaymentValues>) => setV((s) => ({ ...s, ...patch }));

  const submit = async () => {
    setErrors({});
    setFormError(null);
    const n = parseAmount(v.amount);
    if (n === null || n <= 0) {
      setErrors({ amount: 'Enter the amount in ₹' });
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ amount: Math.round(n * 100), paidOn: v.paidOn, note: v.note.trim() ? v.note : null });
    } catch (e) {
      if (e instanceof ServiceError) {
        setErrors(e.fields);
        setFormError(e.message);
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
      <MoneyField label={received ? 'Amount received' : 'Amount paid'} value={v.amount} onChangeText={(amount) => set({ amount })} error={errors.amount} hint={leftHint} />
      <DateField label="Date" value={v.paidOn} onChange={(paidOn) => set({ paidOn })} maximumDate={today} error={errors.paidOn} />
      <TextField
        label="Note (optional)"
        placeholder={received ? 'Where the money went, e.g. kept in locker' : 'e.g. paid by UPI'}
        value={v.note}
        onChangeText={(note) => set({ note })}
        autoCapitalize="sentences"
      />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={saving} />
      {onDelete ? <Button title="Delete" variant="ghost" onClick={onDelete} /> : null}
    </form>
  );
}
