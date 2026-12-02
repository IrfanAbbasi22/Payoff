import { router, Stack as RouterStack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { PaymentForm, PAYMENT_MODES } from '../../features/PaymentForm';
import { formatDate, formatINR } from '../../lib/format';
import { deletePayment, updatePayment } from '../../services';
import { mutate, useAppStore } from '../../stores/appStore';
import { Button, Card, EmptyState, KeyValue, Screen, StatusBadge, Text, space } from '../../ui';
import { Alert } from '../../platform/alert';

export default function PaymentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const [editing, setEditing] = useState(false);
  const state = loans.find((l) => l.facts.payments.some((p) => p.id === id));
  const payment = state?.facts.payments.find((p) => p.id === id);
  if (!state || !payment) return <EmptyState icon="receipt-outline" title="Payment not found" body="It may have been deleted." />;
  const row = state.snapshot.schedule.find((r) => r.seq === payment.installmentSeq);
  const canEdit = state.loan.status === 'active';

  if (editing) {
    return (
      <Screen>
        <RouterStack.Screen options={{ title: 'Edit payment' }} />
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
        <Button title="Cancel" variant="ghost" onPress={() => setEditing(false)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <RouterStack.Screen
        options={{
          headerRight: canEdit
            ? () => (
                <Pressable onPress={() => setEditing(true)} hitSlop={10} accessibilityRole="button">
                  <Text variant="bodyStrong" color="primary">
                    Edit
                  </Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <Card>
        <Text variant="caption" color="textMuted">
          {state.loan.name} · EMI {payment.installmentSeq}
        </Text>
        <Text variant="display" numeric style={{ marginVertical: space.sm }}>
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
      <Button title="Open loan" variant="secondary" onPress={() => router.push(`/loan/${state.loan.id}`)} />
      {canEdit ? (
        <Button
          title="Delete payment"
          variant="danger"
          onPress={() =>
            Alert.alert('Delete this payment?', 'The EMI goes back to unpaid. The activity log keeps a record of the deletion.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => void mutate((ctx) => deletePayment(ctx, payment.id)).then(() => router.back()),
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
