'use client';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore, useTarget } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { DuePaymentForm } from '@/features/dues/components/PaymentForm';
import { recordPayout } from '@/features/targets/services/targetsService';
import { formatINR } from '@/utils/format';
import { Callout, EmptyState, Toast } from '@/components/ui';

/** Send money from a target to the debt it saves for: recorded on both, together. */
export default function NewPayoutScreen() {
  const targetId = useParam('targetId');
  const s = useTarget(targetId);
  const asOf = useAppStore((st) => st.asOf);
  const dues = useAppStore((st) => st.dues.summary.byMe.items);
  const loans = useAppStore((st) => st.loans);
  const nav = useNav();
  const t = s?.target;
  const due = t?.allocDueId ? dues.find((d) => d.due.id === t.allocDueId) : undefined;
  const loan = t?.allocLoanId ? loans.find((l) => l.loan.id === t.allocLoanId) : undefined;
  const name = due?.due.personName ?? loan?.loan.name;
  if (!s || !t || !targetId || !name) {
    return (
      <Page title="Send money" back={targetId ? to.target(targetId) : to.targets}>
        <EmptyState icon="alert-circle" title="Nothing to send to" body="Link the target to a debt first: open it, tap Edit, then choose what it saves for." />
      </Page>
    );
  }
  const nextEmi = loan?.snapshot.schedule.find((r) => r.status !== 'paid');
  const left = due ? due.left : (nextEmi?.dueAmount ?? 0);
  const suggestion = Math.min(s.available, left);
  return (
    <Page title={`Send to ${name}`} back={to.target(targetId)}>
      <Callout tone="info">
        {loan && nextEmi
          ? `Recorded as a payment on EMI ${nextEmi.number} of ${loan.loan.name}, which has ${formatINR(nextEmi.dueAmount)} due. ${formatINR(s.available)} is saved and not yet sent.`
          : `Recorded as money paid to ${name}, who is owed ${formatINR(left)}. ${formatINR(s.available)} is saved and not yet sent.`}
      </Callout>
      <DuePaymentForm
        initial={{ amount: suggestion > 0 ? String(suggestion / 100) : '', paidOn: asOf, note: '' }}
        today={asOf}
        received={false}
        leftHint={`Up to ${formatINR(Math.min(s.available, left))}`}
        submitLabel="Send"
        onSubmit={async (input) => {
          await mutate((ctx) => recordPayout(ctx, targetId, input));
          Toast.show(`Sent ${formatINR(input.amount)} to ${name}`);
          nav.back(to.target(targetId));
        }}
      />
    </Page>
  );
}
