'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { DuePaymentForm } from '@/features/dues/components/PaymentForm';
import { deletePayment, updatePayment } from '@/features/dues/services/duesService';
import { formatINR } from '@/utils/format';
import { Alert, EmptyState } from '@/components/ui';

export default function EditDuePaymentScreen() {
  const id = useParam('id');
  const dues = useAppStore((s) => s.dues);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const payment = dues.payments.find((p) => p.id === id);
  const { toMe, byMe, settled } = dues.summary;
  const s = payment ? [...toMe.items, ...byMe.items, ...settled].find((x) => x.due.id === payment.dueId) : undefined;
  if (!payment || !s) {
    return (
      <Page title="Dues" back={to.dues}>
        <EmptyState icon="alert-circle" title="Payment not found" body="It may have been deleted." />
      </Page>
    );
  }
  const received = s.due.direction === 'to_me';
  const back = to.due(s.due.id);
  const confirmDelete = () =>
    Alert.alert('Delete this payment?', "What's left is worked out again without it.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deletePayment(ctx, payment.id)).then(() => nav.back(back)) },
    ]);
  return (
    <Page title={received ? 'Money received' : 'Money paid'} back={back}>
      <DuePaymentForm
        key={payment.id}
        initial={{ amount: String(payment.amount / 100), paidOn: payment.paidOn, note: payment.note ?? '' }}
        today={asOf}
        received={received}
        leftHint={`Up to ${formatINR(Math.max(0, s.total - s.paid) + payment.amount)} with this payment`}
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await mutate((ctx) => updatePayment(ctx, payment.id, input));
          nav.back(back);
        }}
        onDelete={confirmDelete}
      />
    </Page>
  );
}
