'use client';

import Link from 'next/link';
import { useState } from 'react';

import { PaymentForm, PAYMENT_MODES } from '@/features/payments/components/PaymentForm';
import { formatDate, formatINR } from '@/utils/format';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { deletePayment, updatePayment } from '@/features/payments/services/paymentService';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { Alert, Button, Card, EmptyState, KeyValue, StatusBadge, Text, space } from '@/components/ui';

export default function PaymentDetailScreen() {
  const id = useParam('id');
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const [editing, setEditing] = useState(false);
  const state = loans.find((l) => l.facts.payments.some((p) => p.id === id));
  const payment = state?.facts.payments.find((p) => p.id === id);
  if (!state || !payment) {
    return (
      <Page title="Payment" back={to.payments}>
        <EmptyState icon="receipt" title="Payment not found" body="It may have been deleted." />
      </Page>
    );
  }
  const row = state.snapshot.schedule.find((r) => r.seq === payment.installmentSeq);
  const canEdit = state.loan.status === 'active';

  if (editing) {
    return (
      <Page title="Edit payment" back={to.payments} actions={<HeaderAction label="Cancel" onClick={() => setEditing(false)} />}>
        <PaymentForm
          loans={loans}
          asOf={asOf}
          editingId={payment.id}
          submitLabel="Save changes"
          initial={{
            loanId: payment.loanId,
            installmentSeq: String(payment.installmentSeq),
            paidOn: payment.paidOn,
            amount: String(payment.amount / 100),
            charges: payment.charges ? String(payment.charges / 100) : '',
            mode: payment.mode,
            reference: payment.reference ?? '',
            notes: payment.notes ?? '',
          }}
          onSubmit={async (input, opts) => {
            await mutate((ctx) => updatePayment(ctx, payment.id, input, opts));
            setEditing(false);
          }}
        />
        <Button title="Cancel" variant="ghost" onClick={() => setEditing(false)} />
      </Page>
    );
  }

  return (
    <Page title="Payment" back={to.payments} actions={canEdit ? <HeaderAction label="Edit" ariaLabel="Edit payment" onClick={() => setEditing(true)} /> : null}>
      <Card>
        <Text variant="caption" color="textMuted">
          {state.loan.name}, EMI {payment.installmentSeq}
        </Text>
        <Text variant="display" numeric style={{ margin: `${space.sm}px 0` }}>
          {formatINR(payment.amount)}
        </Text>
        {row ? <StatusBadge status={row.status} pastDue={row.pastDue} /> : null}
      </Card>
      <Card>
        <KeyValue label="Paid on" value={formatDate(payment.paidOn)} />
        {row ? <KeyValue label="EMI due date" value={formatDate(row.dueDate)} /> : null}
        {row ? <KeyValue label="EMI amount" value={formatINR(row.emi)} /> : null}
        {row && row.dueAmount > 0 ? <KeyValue label="Still due on this EMI" value={formatINR(row.dueAmount)} valueColor="warning" /> : null}
        <KeyValue label="Paid via" value={PAYMENT_MODES.find((m) => m.value === payment.mode)?.label ?? payment.mode} />
        <KeyValue label="Charges" value={payment.charges ? formatINR(payment.charges) : '—'} />
        <KeyValue label="Reference" value={payment.reference ?? '—'} />
        {payment.notes ? <KeyValue label="Notes" value={payment.notes} /> : null}
      </Card>
      <Link href={to.loan(state.loan.id)} className="btn btn-secondary">
        Open loan
      </Link>
      {canEdit ? (
        <Button
          title="Delete payment"
          variant="danger"
          onClick={() =>
            Alert.alert('Delete this payment?', 'The EMI goes back to unpaid. The activity log keeps a record of the deletion.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => void mutate((ctx) => deletePayment(ctx, payment.id)).then(() => nav.back(to.payments)),
              },
            ])
          }
        />
      ) : null}
    </Page>
  );
}
