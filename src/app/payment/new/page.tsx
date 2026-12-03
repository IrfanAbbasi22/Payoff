'use client';

import Link from 'next/link';

import { PaymentForm } from '@/features/payments/components/PaymentForm';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { recordPayment } from '@/features/payments/services/paymentService';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { EmptyState } from '@/components/ui';

export default function NewPaymentScreen() {
  const loanId = useParam('loanId');
  const seq = useParam('seq');
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const active = loans.filter((l) => l.loan.status === 'active');
  const back = loanId ? to.loan(loanId) : to.payments;
  if (active.length === 0) {
    return (
      <Page title="Record EMI payment" back={back}>
        <EmptyState
          icon="wallet"
          title="No active loans"
          body="Add a loan first, then record its EMI payments here."
          action={
            <Link href={to.newLoan} replace className="btn btn-primary">
              Add a loan
            </Link>
          }
        />
      </Page>
    );
  }
  const loan = active.find((l) => l.loan.id === loanId) ?? (active.length === 1 ? active[0] : undefined);
  const row = loan
    ? ((seq ? loan.snapshot.schedule.find((r) => String(r.seq) === seq) : undefined) ?? loan.snapshot.schedule.find((r) => r.status !== 'paid'))
    : undefined;
  return (
    <Page title="Record EMI payment" back={back}>
      <PaymentForm
        key={`${loan?.loan.id ?? ''}-${row?.seq ?? ''}`}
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
          nav.back(back);
        }}
      />
    </Page>
  );
}
