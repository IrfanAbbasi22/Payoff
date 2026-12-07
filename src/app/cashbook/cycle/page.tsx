'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useCycle } from '@/hooks/useAppStore';
import { useParam } from '@/hooks/useNav';
import { CycleView } from '@/features/cashbook/components/CycleView';
import { EmptyState } from '@/components/ui';

export default function CycleScreen() {
  const found = useCycle(useParam('id'));
  if (!found) {
    return (
      <Page title="Cash book" back={to.cashbook}>
        <EmptyState icon="alert-circle" title="Cycle not found" body="It may have been reopened or deleted." />
      </Page>
    );
  }
  const { book, summary } = found;
  return (
    <Page title={book.business.name} back={to.business(book.business.id)}>
      <CycleView key={summary.cycle.id} book={book} summary={summary} />
    </Page>
  );
}
