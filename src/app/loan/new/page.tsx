'use client';

import { emptyLoanForm, LoanForm } from '@/features/loans/components/LoanForm';
import { to } from '@/config/routes';
import { useNav } from '@/hooks/useNav';
import { createLoan } from '@/features/loans/services/loanService';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';

export default function NewLoanScreen() {
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  return (
    <Page title="Add loan" back={to.loans}>
      <LoanForm
        initial={emptyLoanForm(asOf)}
        submitLabel="Save loan"
        onSubmit={async (input) => {
          const id = await mutate((ctx) => createLoan(ctx, input));
          nav.replace(to.loan(id));
        }}
      />
    </Page>
  );
}
