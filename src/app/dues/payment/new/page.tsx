'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { DuePaymentForm } from '@/features/dues/components/PaymentForm';
import { recordPayment } from '@/features/dues/services/duesService';
import { formatINR } from '@/utils/format';
import { EmptyState } from '@/components/ui';

export default function NewDuePaymentScreen() {
  const dueId = useParam('dueId');
  const dues = useAppStore((s) => s.dues.summary);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const s = [...dues.toMe.items, ...dues.byMe.items].find((x) => x.due.id === dueId);
  if (!s || !dueId) {
    return (
      <Page title="Dues" back={to.dues}>
        <EmptyState icon="alert-circle" title="Nothing to record here" body="It may be settled or deleted." />
      </Page>
    );
  }
  const received = s.due.direction === 'to_me';
  const suggestion = s.nextDue && s.due.kind === 'instalments' ? String(s.nextDue.amount / 100) : '';
  return (
    <Page title={received ? 'Money received' : 'Money paid'} back={to.due(dueId)}>
      <DuePaymentForm
        initial={{ amount: suggestion, paidOn: asOf, note: '' }}
        today={asOf}
        received={received}
        leftHint={`${formatINR(s.left)} left from ${s.due.personName}`}
        submitLabel="Save"
        onSubmit={async (input) => {
          await mutate((ctx) => recordPayment(ctx, { ...input, dueId }));
          nav.back(to.due(dueId));
        }}
      />
    </Page>
  );
}
