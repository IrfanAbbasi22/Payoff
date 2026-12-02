import { router, Stack as RouterStack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { PREPAY_MODES, PrepaymentForm } from '../../features/PrepaymentForm';
import { formatDate, formatINR, formatMonths } from '../../lib/format';
import { deletePrepayment, updatePrepayment } from '../../services';
import { mutate, useAppStore } from '../../stores/appStore';
import { Button, Card, Divider, EmptyState, KeyValue, Screen, Text, space } from '../../ui';
import { Alert } from '../../platform/alert';

export default function PrepaymentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const [editing, setEditing] = useState(false);
  const state = loans.find((l) => l.facts.prepayments.some((p) => p.id === id));
  const p = state?.facts.prepayments.find((x) => x.id === id);
  if (!state || !p) return <EmptyState icon="trending-down-outline" title="Prepayment not found" body="It may have been deleted." />;
  const effect = state.snapshot.prepaymentEffects.find((e) => e.prepaymentId === p.id);
  const canEdit = state.loan.status === 'active';

  if (editing) {
    return (
      <Screen>
        <RouterStack.Screen options={{ title: 'Edit prepayment' }} />
        <PrepaymentForm
          state={state}
          asOf={asOf}
          editingId={p.id}
          submitLabel="Save changes"
          initial={{
            loanId: p.loanId,
            effectiveDate: p.effectiveDate,
            amount: String(p.amount / 100),
            fee: p.fee ? String(p.fee / 100) : '',
            strategy: p.strategy,
            mode: p.mode,
            reference: p.reference ?? '',
            notes: p.notes ?? '',
          }}
          onSubmit={async (input, opts) => {
            await mutate((ctx) => updatePrepayment(ctx, p.id, input, opts));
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
          {state.loan.name} · {p.strategy === 'reduce_emi' ? 'Reduce EMI' : 'Reduce tenure'}
        </Text>
        <Text variant="display" numeric style={{ marginVertical: space.sm }}>
          {formatINR(p.amount)}
        </Text>
        <Text variant="label" color="textMuted">
          Paid {formatDate(p.effectiveDate)}
        </Text>
      </Card>
      {effect ? (
        <Card>
          <KeyValue label="Principal before → after" value={`${formatINR(effect.principalBefore, { decimals: 'never' })} → ${formatINR(effect.principalAfter, { decimals: 'never' })}`} />
          <KeyValue label="EMI before → after" value={`${formatINR(effect.emiBefore)} → ${formatINR(effect.emiAfter)}`} />
          <KeyValue label="EMIs left before → after" value={`${effect.remainingBefore} → ${effect.remainingAfter}`} />
          {effect.remainingBefore > effect.remainingAfter ? <KeyValue label="Tenure cut" value={formatMonths(effect.remainingBefore - effect.remainingAfter)} /> : null}
          <Divider style={{ marginVertical: space.sm }} />
          <KeyValue label="Interest saved (est.)" value={formatINR(effect.interestSaved, { decimals: 'never' })} valueColor="success" />
          <Text variant="caption" color="textFaint" style={{ marginTop: space.xs }}>
            Compared with the same loan without this prepayment, counting earlier prepayments.
          </Text>
        </Card>
      ) : null}
      <Card>
        <KeyValue label="Charges" value={p.fee ? formatINR(p.fee) : '—'} />
        <KeyValue label="Paid via" value={PREPAY_MODES.find((m) => m.value === p.mode)?.label ?? p.mode} />
        <KeyValue label="Reference" value={p.reference ?? '—'} />
        {p.notes ? <KeyValue label="Notes" value={p.notes} /> : null}
      </Card>
      <Button title="Open loan" variant="secondary" onPress={() => router.push(`/loan/${state.loan.id}`)} />
      {canEdit ? (
        <Button
          title="Delete prepayment"
          variant="danger"
          onPress={() =>
            Alert.alert('Delete this prepayment?', 'The schedule is recalculated without it. The activity log keeps a record.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deletePrepayment(ctx, p.id)).then(() => router.back()) },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
