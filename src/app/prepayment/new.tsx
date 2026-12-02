import { router, useLocalSearchParams } from 'expo-router';

import { emptyPrepaymentForm, PrepaymentForm } from '../../features/PrepaymentForm';
import { recordPrepayment } from '../../services';
import { mutate, useAppStore } from '../../stores/appStore';
import { Button, ChipSelect, EmptyState, Screen } from '../../ui';

export default function NewPrepaymentScreen() {
  const params = useLocalSearchParams<{ loanId?: string }>();
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const active = loans.filter((l) => l.loan.status === 'active' && l.snapshot.outstanding > 0);
  if (active.length === 0) {
    return (
      <EmptyState
        icon="trending-down-outline"
        title="Nothing to prepay"
        body="Prepayments can be recorded on active loans with principal outstanding."
        action={<Button title="Add a loan" onPress={() => router.replace('/loan/new')} />}
      />
    );
  }
  const state = active.find((l) => l.loan.id === params.loanId) ?? (active.length === 1 ? active[0] : undefined);
  if (!state) {
    return (
      <Screen>
        <ChipSelect
          label="Which loan did you prepay?"
          value={null}
          onChange={(id) => router.setParams({ loanId: id })}
          options={active.map((l) => ({ value: l.loan.id as string, label: l.loan.name }))}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <PrepaymentForm
        key={state.loan.id}
        state={state}
        asOf={asOf}
        submitLabel="Save prepayment"
        initial={emptyPrepaymentForm(state.loan.id, asOf)}
        onSubmit={async (input, opts) => {
          await mutate((ctx) => recordPrepayment(ctx, input, opts));
          router.back();
        }}
      />
    </Screen>
  );
}
