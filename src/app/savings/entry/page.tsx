'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { MoneyForm, type MoneyFormValues } from '@/features/savings/components/MoneyForm';
import { deleteEntry, saveMoney } from '@/features/savings/services/savingsService';
import type { MoneyEntry } from '@/types/savings';
import { Alert, EmptyState } from '@/components/ui';

/** The form values for a saved entry; a move is shown from its 'out' half to its 'in' half. */
function toForm(entry: MoneyEntry, halves: MoneyEntry[]): MoneyFormValues {
  const from = halves.find((h) => h.kind === 'out') ?? entry;
  const dest = halves.find((h) => h.kind === 'in') ?? entry;
  const move = entry.moveId !== null;
  return {
    kind: move ? 'move' : entry.kind,
    personId: from.personId,
    newPerson: '',
    placeId: from.placeId,
    newPlace: '',
    toPersonId: move ? dest.personId : from.personId,
    newToPerson: '',
    toPlaceId: move ? dest.placeId : '',
    newToPlace: '',
    amount: String(entry.amount / 100),
    entryDate: entry.entryDate,
    note: entry.note ?? '',
  };
}

const TITLE = { in: 'Money added', out: 'Money taken out', move: 'Money moved' } as const;

export default function EditMoneyScreen() {
  const id = useParam('id');
  const savings = useAppStore((s) => s.savings);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const entry = savings.entries.find((e) => e.id === id);
  if (!entry) {
    return (
      <Page title="Savings" back={to.savings}>
        <EmptyState icon="alert-circle" title="Entry not found" body="It may have been deleted." />
      </Page>
    );
  }
  const halves = entry.moveId ? savings.entries.filter((e) => e.moveId === entry.moveId) : [entry];
  const initial = toForm(entry, halves);
  const confirmDelete = () =>
    Alert.alert(entry.moveId ? 'Delete this move?' : 'Delete this entry?', 'The balances are worked out again without it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deleteEntry(ctx, entry.id)).then(() => nav.back(to.savings)) },
    ]);
  return (
    <Page title={TITLE[initial.kind]} back={to.savings}>
      <MoneyForm
        key={entry.id}
        initial={initial}
        savings={savings}
        today={asOf}
        editingIds={new Set(halves.map((h) => h.id))}
        lockKind
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await mutate((ctx) => saveMoney(ctx, input, entry.id));
          nav.back(to.savings);
        }}
        onDelete={confirmDelete}
      />
    </Page>
  );
}
