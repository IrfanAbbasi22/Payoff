'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { DueForm, emptyDueForm } from '@/features/dues/components/DueForm';
import { createDue } from '@/features/dues/services/duesService';
import { recentNames } from '@/features/dues/utils/dues';

export default function NewDueScreen() {
  const direction = useParam('direction') === 'by_me' ? 'by_me' : 'to_me';
  const dues = useAppStore((s) => s.dues.dues);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  return (
    <Page title={direction === 'to_me' ? 'Someone owes me' : 'I owe someone'} back={to.dues}>
      <DueForm
        initial={emptyDueForm(direction, asOf)}
        names={recentNames(dues)}
        submitLabel="Save"
        onSubmit={async (input) => {
          const id = await mutate((ctx) => createDue(ctx, input));
          nav.replace(to.due(id));
        }}
      />
    </Page>
  );
}
