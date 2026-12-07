'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { EntryForm } from '@/features/cashbook/components/EntryForm';
import { deleteEntry, updateEntry } from '@/features/cashbook/services/cashbookService';
import { topLabels } from '@/features/cashbook/utils/cashbook';
import type { CashbookState } from '@/types/cashbook';
import { Alert, EmptyState } from '@/components/ui';

function findEntry(books: CashbookState[], id: string | undefined) {
  for (const book of books) {
    for (const summary of book.cycles) {
      const entry = summary.entries.find((e) => e.id === id);
      if (entry) return { book, summary, entry };
    }
  }
  return undefined;
}

export default function EditEntryScreen() {
  const id = useParam('id');
  const books = useAppStore((s) => s.cashbooks);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const found = findEntry(books, id);

  if (!found) {
    return (
      <Page title="Cash book" back={to.cashbook}>
        <EmptyState icon="alert-circle" title="Entry not found" body="It may have been deleted." />
      </Page>
    );
  }
  const { book, summary, entry } = found;
  const back = summary.cycle.id === book.current.cycle.id ? to.business(book.business.id) : to.cycle(summary.cycle.id);
  const confirmDelete = () =>
    Alert.alert('Delete this entry?', 'The totals and any carried balances after it are worked out again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deleteEntry(ctx, entry.id)).then(() => nav.back(back)) },
    ]);
  return (
    <Page title={entry.kind === 'in' ? 'Takings' : 'Expense'} back={back}>
      <EntryForm
        key={entry.id}
        initial={{ kind: entry.kind, amount: String(entry.amount / 100), entryDate: entry.entryDate, label: entry.label ?? '', note: entry.note ?? '' }}
        labels={topLabels(book.cycles)}
        today={asOf}
        submitLabel="Save changes"
        onSubmit={async (fields) => {
          await mutate((ctx) => updateEntry(ctx, entry.id, fields));
          nav.back(back);
        }}
        onDelete={confirmDelete}
      />
    </Page>
  );
}
