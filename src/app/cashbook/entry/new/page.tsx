'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore, useCycle } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { EntryForm } from '@/features/cashbook/components/EntryForm';
import { addEntry } from '@/features/cashbook/services/cashbookService';
import { topLabels } from '@/features/cashbook/utils/cashbook';
import { EmptyState } from '@/components/ui';

export default function NewEntryScreen() {
  const cycleId = useParam('cycleId');
  const kind = useParam('kind') === 'out' ? 'out' : 'in';
  const found = useCycle(cycleId);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  if (!found || !cycleId) {
    return (
      <Page title="Cash book" back={to.cashbook}>
        <EmptyState icon="alert-circle" title="Cycle not found" body="It may have been reopened or deleted." />
      </Page>
    );
  }
  const back = found.summary.cycle.id === found.book.current.cycle.id ? to.business(found.book.business.id) : to.cycle(cycleId);
  return (
    <Page title={kind === 'in' ? 'Add takings' : 'Add expense'} back={back}>
      <EntryForm
        initial={{ kind, amount: '', entryDate: asOf, label: '', note: '' }}
        labels={topLabels(found.book.cycles)}
        today={asOf}
        submitLabel="Save"
        onSubmit={async (fields) => {
          await mutate((ctx) => addEntry(ctx, { ...fields, cycleId }));
          nav.back(back);
        }}
      />
    </Page>
  );
}
