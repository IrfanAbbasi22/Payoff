import { router, useLocalSearchParams } from 'expo-router';

import { PaymentForm } from '../../features/PaymentForm';
import { recordPayment } from '../../services';
import { mutate, useAppStore } from '../../stores/appStore';
import { Button, EmptyState, Screen } from '../../ui';

export default function NewPaymentScreen() {
  const params = useLocalSearchParams<{ loanId?: string; seq?: string }>();
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const active = loans.filter((l) => l.loan.status === 'active');
  if (active.length === 0) {
    return (
      <EmptyState
        icon="wallet-outline"
        title="No active loans"
        body="Add a loan first, then record its EMI payments here."
        action={<Button title="Add a loan" onPress={() => router.replace('/loan/new')} />}
      />
    );
  }
  const loan = active.find((l) => l.loan.id === params.loanId) ?? (active.length === 1 ? active[0] : undefined);
  const row = loan
    ? (params.seq ? loan.snapshot.schedule.find((r) => String(r.seq) === params.seq) : undefined) ??
      loan.snapshot.schedule.find((r) => r.status !== 'paid')
    : undefined;
  return (
    <Screen>
      <PaymentForm
        loans={loans}
        asOf={asOf}
        submitLabel="Save payment"
        initial={{
          loanId: loan?.loan.id ?? '',
          installmentSeq: row ? String(row.seq) : '',
          paidOn: row && row.dueDate < asOf ? row.dueDate : asOf,
          amount: row ? String(row.dueAmount / 100) : '',
          charges: '',
          mode: 'auto_debit',
          reference: '',
          notes: '',
        }}
        onSubmit={async (input, opts) => {
          await mutate((ctx) => recordPayment(ctx, input, opts));
          router.back();
        }}
      />
    </Screen>
  );
}
