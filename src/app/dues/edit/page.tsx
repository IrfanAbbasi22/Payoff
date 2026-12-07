'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { DueForm, dueToForm } from '@/features/dues/components/DueForm';
import { updateDue } from '@/features/dues/services/duesService';
import { recentNames } from '@/features/dues/utils/dues';
import { EmptyState } from '@/components/ui';

export default function EditDueScreen() {
  const id = useParam('id');
  const dues = useAppStore((s) => s.dues.dues);
  const nav = useNav();
  const due = dues.find((d) => d.id === id);
  if (!due) {
    return (
      <Page title="Dues" back={to.dues}>
        <EmptyState icon="alert-circle" title="Not found" body="It may have been deleted." />
      </Page>
    );
  }
  return (
    <Page title="Edit" back={to.due(due.id)}>
      <DueForm
        key={due.id}
        initial={dueToForm(due)}
        names={recentNames(dues)}
        lockDirection
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await mutate((ctx) => updateDue(ctx, due.id, input));
          nav.back(to.due(due.id));
        }}
      />
    </Page>
  );
}
