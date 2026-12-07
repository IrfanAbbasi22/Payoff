'use client';

import { LoanForm } from '@/features/loans/components/LoanForm';
import { loanToForm } from '@/features/loans/schemas/loanSchemas';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { updateLoan } from '@/features/loans/services/loanService';
import { Page } from '@/components/layout/Page';
import { mutate, useLoanState } from '@/hooks/useAppStore';
import { EmptyState } from '@/components/ui';

export default function EditLoanScreen() {
  const id = useParam('id');
  const state = useLoanState(id);
  const nav = useNav();
  if (!state) {
    return (
      <Page title="Edit loan" back={to.loans}>
        <EmptyState icon="alert-circle" title="Loan not found" />
      </Page>
    );
  }
  const { loan, facts } = state;
  return (
    <Page title="Edit loan" back={to.loan(loan.id)}>
      <LoanForm
        key={loan.id}
        initial={loanToForm(loan)}
        submitLabel="Save changes"
        lockMode
        hasHistory={facts.payments.length > 0 || facts.prepayments.length > 0}
        onSubmit={async (input) => {
          await mutate((ctx) => updateLoan(ctx, loan.id, input));
          nav.back(to.loan(loan.id));
        }}
      />
    </Page>
  );
}
