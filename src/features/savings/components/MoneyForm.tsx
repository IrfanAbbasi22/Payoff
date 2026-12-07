'use client';

import { useState } from 'react';

import { ServiceError } from '@/lib/serviceContext';
import type { SavingsState } from '@/types/savings';
import { formatINR } from '@/utils/format';
import { parseAmount } from '@/utils/parse';
import { Button, Callout, ChipSelect, DateField, MoneyField, SectionHeader, Stack, TextField, space } from '@/components/ui';
import type { MoneyFormInput, Ref } from '../services/savingsService';
import { balanceOf } from '../utils/savings';

const NEW = '__new__';

export type MoneyKind = 'in' | 'out' | 'move';

export interface MoneyFormValues {
  kind: MoneyKind;
  /** An id, NEW for a new name, or '' when nothing is chosen. */
  personId: string;
  newPerson: string;
  placeId: string;
  newPlace: string;
  toPersonId: string;
  newToPerson: string;
  toPlaceId: string;
  newToPlace: string;
  amount: string;
  entryDate: string;
  note: string;
}

export function emptyMoneyForm(kind: MoneyKind, today: string, savings: SavingsState, preset: { personId?: string; placeId?: string } = {}): MoneyFormValues {
  // With no people or places yet, start on "+ New" so the name field is ready.
  const personId = preset.personId ?? (savings.people.length === 0 ? NEW : savings.people.length === 1 ? savings.people[0]!.id : '');
  const placeId = preset.placeId ?? (savings.places.length === 0 ? NEW : '');
  return { kind, personId, newPerson: '', placeId, newPlace: '', toPersonId: personId, newToPerson: '', toPlaceId: '', newToPlace: '', amount: '', entryDate: today, note: '' };
}

/** Whose money, or where: the existing names as chips, plus "+ New" with a name field. */
function Picker({ label, items, value, onChange, newName, onNewName, newLabel, error }: {
  label: string;
  items: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
  newName: string;
  onNewName: (name: string) => void;
  newLabel: string;
  error?: string;
}) {
  return (
    <Stack gap={space.sm}>
      <ChipSelect label={label} value={value || null} onChange={onChange} options={[...items.map((i) => ({ value: i.id, label: i.name })), { value: NEW, label: newLabel }]} error={error} />
      {value === NEW ? <TextField label="Name" placeholder={newLabel === '+ New person' ? 'e.g. Dady' : 'e.g. Locker'} value={newName} onChangeText={onNewName} autoCapitalize="words" /> : null}
    </Stack>
  );
}

const ref = (id: string, newName: string): Ref | undefined => (id === NEW ? { newName } : id ? { id } : undefined);

/**
 * Add money, take out or move. New people and places can be typed straight in;
 * they're created together with the entry.
 */
export function MoneyForm({ initial, savings, today, editingIds, lockKind, submitLabel, onSubmit, onDelete }: {
  initial: MoneyFormValues;
  savings: SavingsState;
  today: string;
  /** Entries being edited, left out of the "available" figure. */
  editingIds?: ReadonlySet<string>;
  lockKind?: boolean;
  submitLabel: string;
  onSubmit: (input: MoneyFormInput) => Promise<void>;
  onDelete?: () => void;
}) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<MoneyFormValues>) => setV((s) => ({ ...s, ...patch }));
  const move = v.kind === 'move';

  const personName = (id: string) => savings.people.find((p) => p.id === id)?.name;
  const placeName = (id: string) => savings.places.find((p) => p.id === id)?.name;
  const known = (id: string) => id !== '' && id !== NEW;
  const available =
    v.kind !== 'in' && known(v.personId) && known(v.placeId) ? balanceOf(savings.entries, v.personId, v.placeId, editingIds) : null;
  const availableHint =
    available === null ? undefined : `${personName(v.personId)} has ${formatINR(Math.max(0, available))} in the ${placeName(v.placeId)}`;

  const submit = async () => {
    setErrors({});
    setFormError(null);
    const rupees = parseAmount(v.amount);
    if (rupees === null || rupees <= 0) {
      setErrors({ amount: 'Enter the amount in ₹' });
      return;
    }
    const person = ref(v.personId, v.newPerson);
    const place = ref(v.placeId, v.newPlace);
    if (!person || !place) {
      setFormError(move ? 'Choose whose money and the place it comes from.' : 'Choose whose money it is and where it is kept.');
      return;
    }
    const input: MoneyFormInput = { kind: v.kind, person, place, entryDate: v.entryDate, amount: Math.round(rupees * 100), note: v.note.trim() ? v.note : null };
    if (move) {
      input.toPerson = ref(v.toPersonId, v.newToPerson);
      input.toPlace = ref(v.toPlaceId, v.newToPlace);
      if (!input.toPerson || !input.toPlace) {
        setFormError('Choose whose money it becomes and the place it goes to.');
        return;
      }
    }
    setSaving(true);
    try {
      await onSubmit(input);
    } catch (e) {
      if (e instanceof ServiceError) {
        const { amount, entryDate } = e.fields;
        setErrors({ ...(amount ? { amount } : {}), ...(entryDate ? { entryDate } : {}) });
        if (!amount && !entryDate) setFormError(e.message);
        else if (e.code === 'NOT_ENOUGH') setFormError(e.message);
      } else setFormError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const fromPickers = (
    <>
      <Picker
        label="Whose money"
        items={savings.people}
        value={v.personId}
        onChange={(personId) => set({ personId, ...(v.toPersonId === v.personId || v.toPersonId === '' ? { toPersonId: personId } : {}) })}
        newName={v.newPerson}
        onNewName={(newPerson) => set({ newPerson })}
        newLabel="+ New person"
      />
      <Picker label={move ? 'Taken from' : 'Where'} items={savings.places} value={v.placeId} onChange={(placeId) => set({ placeId })} newName={v.newPlace} onNewName={(newPlace) => set({ newPlace })} newLabel="+ New place" />
    </>
  );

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
      {lockKind ? null : (
        <ChipSelect
          value={v.kind}
          onChange={(kind) => set({ kind })}
          options={[
            { value: 'in', label: 'Add money' },
            { value: 'out', label: 'Take out' },
            { value: 'move', label: 'Move' },
          ]}
        />
      )}
      {move ? (
        <>
          <SectionHeader title="From" />
          {fromPickers}
          <SectionHeader title="To" />
          <Picker
            label="Whose money"
            items={savings.people}
            value={v.toPersonId}
            onChange={(toPersonId) => set({ toPersonId })}
            newName={v.newToPerson}
            onNewName={(newToPerson) => set({ newToPerson })}
            newLabel="+ New person"
          />
          <Picker label="Put in" items={savings.places} value={v.toPlaceId} onChange={(toPlaceId) => set({ toPlaceId })} newName={v.newToPlace} onNewName={(newToPlace) => set({ newToPlace })} newLabel="+ New place" />
        </>
      ) : (
        fromPickers
      )}
      <MoneyField label="Amount" value={v.amount} onChangeText={(amount) => set({ amount })} error={errors.amount} hint={availableHint} />
      <DateField label="Date" value={v.entryDate} onChange={(entryDate) => set({ entryDate })} maximumDate={today} error={errors.entryDate} />
      <TextField label="Note (optional)" placeholder="e.g. from Dady, for the mobile" value={v.note} onChangeText={(note) => set({ note })} autoCapitalize="sentences" />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={saving} />
      {onDelete ? <Button title="Delete" variant="ghost" onClick={onDelete} /> : null}
    </form>
  );
}
