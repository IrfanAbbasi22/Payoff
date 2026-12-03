'use client';

import Link from 'next/link';

import { emptyPrepaymentForm, PrepaymentForm } from '@/features/prepayments/components/PrepaymentForm';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { recordPrepayment } from '@/features/prepayments/services/prepaymentService';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { ChipSelect, EmptyState } from '@/components/ui';

export default function NewPrepaymentScreen() {
  const loanId = useParam('loanId');
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const active = loans.filter((l) => l.loan.status === 'active' && l.snapshot.outstanding > 0);
  const back = loanId ? to.loan(loanId) : to.dashboard;
  if (active.length === 0) {
    return (
      <Page title="Record prepayment" back={back}>
        <EmptyState
          icon="trending-down"
          title="Nothing to prepay"
          body="Prepayments can be recorded on active loans with principal outstanding."
          action={
            <Link href={to.newLoan} replace className="btn btn-primary">
              Add a loan
            </Link>
          }
        />
      </Page>
    );
  }
  const state = active.find((l) => l.loan.id === loanId) ?? (active.length === 1 ? active[0] : undefined);
  if (!state) {
    return (
      <Page title="Record prepayment" back={back}>
        <ChipSelect
          label="Which loan did you prepay?"
          value={null}
          onChange={(id) => nav.replace(to.newPrepayment({ loanId: id }))}
          options={active.map((l) => ({ value: l.loan.id as string, label: l.loan.name }))}
        />
      </Page>
    );
  }
  return (
    <Page title="Record prepayment" back={back}>
      <PrepaymentForm
        key={state.loan.id}
        state={state}
        asOf={asOf}
        submitLabel="Save prepayment"
        initial={emptyPrepaymentForm(state.loan.id, asOf)}
        onSubmit={async (input, opts) => {
          await mutate((ctx) => recordPrepayment(ctx, input, opts));
          nav.back(back);
        }}
      />
    </Page>
  );
}
