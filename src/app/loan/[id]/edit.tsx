import { router, useLocalSearchParams } from 'expo-router';

import { LoanForm, loanToForm } from '../../../features/LoanForm';
import { updateLoan } from '../../../services';
import { mutate, useLoanState } from '../../../stores/appStore';
import { EmptyState, Screen } from '../../../ui';

export default function EditLoanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useLoanState(id);
  if (!state) return <EmptyState icon="alert-circle-outline" title="Loan not found" />;
  const { loan, facts } = state;
  return (
    <Screen>
      <LoanForm
        initial={loanToForm(loan)}
        submitLabel="Save changes"
        hasHistory={facts.payments.length > 0 || facts.prepayments.length > 0}
        onSubmit={async (input) => {
          await mutate((ctx) => updateLoan(ctx, loan.id, input));
          router.back();
        }}
      />
    </Screen>
  );
}
