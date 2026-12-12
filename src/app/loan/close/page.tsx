'use client';

import { useMemo, useState } from 'react';

import type { ClosureKind, ISODate } from '@/types/domain';
import { toPaise } from '@/utils/parse';
import { isValidISODate } from '@/lib/engine/dates';
import { PREPAY_MODES } from '@/features/prepayments/components/PrepaymentForm';
import { formatINR } from '@/utils/format';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { CLOSURE_LABEL, closeLoan } from '@/features/loans/services/closureService';
import { maxPrepayment } from '@/features/prepayments/services/prepaymentService';
import { ServiceError } from '@/lib/serviceContext';
import { type LoanState } from '@/features/loans/services/loanService';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore, useLoanState } from '@/hooks/useAppStore';
import { Button, Callout, Card, ChipSelect, DateField, EmptyState, KeyValue, MoneyField, NotesField, Stack, Text, TextField, space } from '@/components/ui';

type Mode = (typeof PREPAY_MODES)[number]['value'];

export default function CloseLoanScreen() {
  const id = useParam('id');
  const state = useLoanState(id);
  if (!state) {
    return (
      <Page title="Close loan" back={to.loans}>
        <EmptyState icon="alert-circle" title="Loan not found" />
      </Page>
    );
  }
  if (state.loan.status === 'closed') {
    return (
      <Page title="Close loan" back={to.loan(state.loan.id)}>
        <EmptyState icon="checkmark-done" title="Already closed" body="Reopen it from the loan screen if that was a mistake." />
      </Page>
    );
  }
  return <CloseForm key={state.loan.id} state={state} />;
}

function CloseForm({ state }: { state: LoanState }) {
  const amountParam = useParam('amount');
  const dateParam = useParam('date');
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const paidOff = state.snapshot.outstanding === 0;
  const [kind, setKind] = useState<ClosureKind>(paidOff ? 'natural' : 'foreclosure');
  const [closedOn, setClosedOn] = useState<string>(dateParam ?? asOf);
  const [amount, setAmount] = useState<string | null>(amountParam ?? null);
  const [fee, setFee] = useState('');
  const [mode, setMode] = useState<Mode>('bank_transfer');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const date = isValidISODate(closedOn) ? (closedOn as ISODate) : null;
  const max = useMemo(() => (date && date >= state.loan.startDate ? maxPrepayment(state, date, asOf) : null), [state, date, asOf]);

  const paysPrincipal = kind === 'foreclosure' || kind === 'settlement';
  const amountText = amount ?? (max !== null ? String(max / 100) : '');

  const submit = async () => {
    setError(null);
    setFieldErrors({});
    setSaving(true);
    try {
      await mutate((ctx) =>
        closeLoan(ctx, {
          loanId: state.loan.id,
          closedOn,
          kind,
          finalPayment: paysPrincipal ? toPaise(amountText) : 0,
          fee: paysPrincipal ? toPaise(fee || '0') : 0,
          mode,
          reference,
          notes,
        }),
      );
      nav.back(to.loan(state.loan.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not close the loan');
      if (e instanceof ServiceError) setFieldErrors(e.fields);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title="Close loan" back={to.loan(state.loan.id)}>
      <Text variant="heading" as="h2">
        {state.loan.name}
      </Text>
      <ChipSelect<ClosureKind>
        label="How did it close?"
        value={kind}
        onChange={setKind}
        options={(Object.keys(CLOSURE_LABEL) as ClosureKind[]).map((k) => ({ value: k, label: CLOSURE_LABEL[k] }))}
      />
      <DateField label="Closed on" value={closedOn} onChange={setClosedOn} minimumDate={state.loan.startDate} maximumDate={asOf} error={fieldErrors.closedOn} />

      {max !== null ? (
        <Card>
          <KeyValue label="Principal outstanding on that date (est.)" value={formatINR(max)} />
          <Text variant="caption" color="textFaint" style={{ marginTop: space.xs }}>
            Assumes every EMI before it was paid. Use the figure in your lender&apos;s foreclosure letter if it differs.
          </Text>
        </Card>
      ) : null}

      {paysPrincipal ? (
        <Stack gap={space.lg}>
          <MoneyField
            label="Principal paid to close"
            value={amountText}
            onChangeText={setAmount}
            error={fieldErrors.finalPayment}
            hint="Recorded as a final prepayment, so interest saved stays accurate"
          />
          <MoneyField label="Foreclosure charges, GST and part-month interest" value={fee} onChangeText={setFee} hint="Everything you paid on top of principal" />
          <ChipSelect label="Paid via" value={mode} onChange={setMode} options={PREPAY_MODES} />
          <TextField label="Reference (optional)" autoCapitalize="characters" value={reference} onChangeText={setReference} />
        </Stack>
      ) : null}

      {kind === 'settlement' ? (
        <Callout tone="warning">A settlement is usually reported to credit bureaus as &quot;settled&quot;, not &quot;closed&quot;, which can lower your credit score.</Callout>
      ) : null}
      {kind === 'natural' && !paidOff ? (
        <Callout tone="info">
          Payoff still shows principal outstanding. Record any missing EMIs or a lender balance correction first, or close anyway if your lender confirmed it.
        </Callout>
      ) : null}

      <NotesField label="Notes (optional)" placeholder="NOC received, letter reference…" value={notes} onChangeText={setNotes} />
      {error ? <Callout tone="danger">{error}</Callout> : null}
      <Button title="Close loan" onClick={() => void submit()} loading={saving} />
      <Text variant="caption" color="textFaint">
        Future EMIs are removed. You can reopen the loan later; nothing recorded is deleted.
      </Text>
    </Page>
  );
}
