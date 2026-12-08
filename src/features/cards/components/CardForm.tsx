'use client';

import { useState } from 'react';

import { ServiceError } from '@/lib/serviceContext';
import type { CreditCard } from '@/types/cards';
import { parseAmount } from '@/utils/parse';
import { Button, Callout, MoneyField, Stack, Text, TextField, space } from '@/components/ui';
import type { CardInput } from '../schemas/cardsSchemas';
import { availableLine } from '../utils/cards';

export interface CardFormValues {
  name: string;
  limit: string;
  outstanding: string;
  notes: string;
}

/** Fields that show their own error message under the input. */
const SHOWN_FIELDS = new Set(['name', 'limit', 'outstanding', 'notes']);

const rupees = (paise: number) => String(paise / 100);
const toPaise = (s: string) => {
  const n = parseAmount(s);
  return n === null ? null : Math.round(n * 100);
};

export function emptyCardForm(): CardFormValues {
  return { name: '', limit: '', outstanding: '', notes: '' };
}

export function cardToForm(c: CreditCard): CardFormValues {
  return { name: c.name, limit: rupees(c.limit), outstanding: rupees(c.outstanding), notes: c.notes ?? '' };
}

/** A card's name, total limit and what's outstanding on it now. */
export function CardForm({ initial, submitLabel, onSubmit }: { initial: CardFormValues; submitLabel: string; onSubmit: (input: CardInput) => Promise<void> }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<CardFormValues>) => setV((s) => ({ ...s, ...patch }));

  const limit = toPaise(v.limit);
  // A blank outstanding means nothing is owed on the card.
  const outstanding = v.outstanding.trim() === '' ? 0 : toPaise(v.outstanding);
  const line = limit && limit > 0 && outstanding !== null ? availableLine(limit, outstanding) : null;

  const submit = async () => {
    setErrors({});
    setFormError(null);
    if (outstanding === null) {
      setErrors({ outstanding: 'Enter the outstanding in ₹' });
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ name: v.name, limit, outstanding, notes: v.notes.trim() ? v.notes : null });
    } catch (e) {
      if (e instanceof ServiceError) {
        setErrors(e.fields);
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
      <TextField label="Card name" placeholder="e.g. HDFC Millennia" value={v.name} onChangeText={(name) => set({ name })} error={errors.name} autoCapitalize="words" />
      <Stack gap={space.sm}>
        <MoneyField label="Total limit" value={v.limit} onChangeText={(limit) => set({ limit })} error={errors.limit} />
        <MoneyField label="Current outstanding" value={v.outstanding} onChangeText={(o) => set({ outstanding: o })} error={errors.outstanding} hint="What you owe on the card now, from your bank's app" />
        {line ? (
          <Text variant="label" color={outstanding !== null && limit !== null && outstanding > limit ? 'danger' : 'textMuted'} numeric>
            {line}
          </Text>
        ) : null}
      </Stack>
      <TextField label="Notes (optional)" value={v.notes} onChangeText={(notes) => set({ notes })} error={errors.notes} multiline autoCapitalize="sentences" />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={saving} />
    </form>
  );
}
