import { router } from 'expo-router';

import { emptyLoanForm, LoanForm } from '../../features/LoanForm';
import { createLoan } from '../../services';
import { mutate, useAppStore } from '../../stores/appStore';
import { Screen } from '../../ui';

export default function NewLoanScreen() {
  const asOf = useAppStore((s) => s.asOf);
  return (
    <Screen>
      <LoanForm
        initial={emptyLoanForm(asOf)}
        submitLabel="Save loan"
        onSubmit={async (input) => {
          const id = await mutate((ctx) => createLoan(ctx, input));
          router.dismiss();
          router.push(`/loan/${id}`);
        }}
      />
    </Screen>
  );
}
