'use client';

import { useMemo, useState } from 'react';

import type { BalanceAdjustment, ISODate } from '@/types/domain';
import { toPaise, parseAmount, parsePercent } from '@/utils/parse';
import { isValidISODate } from '@/lib/engine/dates';
import { formatDate, formatINR, formatPercentBp } from '@/utils/format';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { calculatedBalanceOn, deleteBalanceCorrection, deleteTermsChange, recordBalanceCorrection, recordTermsChange } from '@/features/loans/services/correctionService';
import { ServiceError } from '@/lib/serviceContext';
import { type LoanState } from '@/features/loans/services/loanService';
import { Page } from '@/components/layout/Page';
import { mutate, useAppStore, useLoanState } from '@/hooks/useAppStore';
import {
  Alert,
  Button,
  Callout,
  Card,
  ChipSelect,
  DateField,
  Divider,
  EmptyState,
  KeyValue,
  ListRow,
  MoneyField,
  SectionHeader,
  Segmented,
  Stack,
  Text,
  TextField,
  space,
} from '@/components/ui';

const SOURCES: { value: BalanceAdjustment['source']; label: string }[] = [
  { value: 'app_screenshot', label: 'Lender app' },
  { value: 'statement', label: 'Statement' },
  { value: 'foreclosure_letter', label: 'Foreclosure letter' },
  { value: 'other', label: 'Other' },
];

export default function CorrectLoanScreen() {
  const id = useParam('id');
  const state = useLoanState(id);
  if (!state) {
    return (
      <Page title="Correct loan" back={to.loans}>
        <EmptyState icon="alert-circle" title="Loan not found" />
      </Page>
    );
  }
  return <CorrectForm key={state.loan.id} state={state} />;
}

function CorrectForm({ state }: { state: LoanState }) {
  const tabParam = useParam('tab');
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const [tab, setTab] = useState<'balance' | 'terms'>(tabParam === 'terms' ? 'terms' : 'balance');
  const [date, setDate] = useState<string>(asOf);
  const [balance, setBalance] = useState('');
  const [thenKeep, setThenKeep] = useState<'emi' | 'end_date'>('emi');
  const [source, setSource] = useState<BalanceAdjustment['source']>('app_screenshot');
  const [rate, setRate] = useState('');
  const [emi, setEmi] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const validDate = isValidISODate(date) ? (date as ISODate) : null;
  const calculated = useMemo(
    () => (validDate && validDate >= state.loan.startDate && validDate <= asOf ? calculatedBalanceOn(state, validDate, asOf) : null),
    [state, validDate, asOf],
  );

  const { loan, facts } = state;
  const lender = parseAmount(balance);
  const delta = lender !== null && calculated !== null ? toPaise(balance) - calculated : null;

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setFields({});
    setSaving(true);
    try {
      await fn();
      nav.back(to.loan(loan.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      if (e instanceof ServiceError) setFields(e.fields);
    } finally {
      setSaving(false);
    }
  };

  const saveBalance = () =>
    run(() =>
      mutate((ctx) =>
        recordBalanceCorrection(ctx, {
          loanId: loan.id,
          asOfDate: date,
          lenderBalance: lender === null ? -1 : toPaise(balance),
          thenKeep,
          source,
          reason,
        }),
      ),
    );

  const saveTerms = () =>
    run(() =>
      mutate((ctx) =>
        recordTermsChange(ctx, {
          loanId: loan.id,
          effectiveDate: date,
          newRate: rate.trim() ? Math.round((parsePercent(rate) ?? -1) * 100) : null,
          newEmi: emi.trim() ? toPaise(emi) : null,
          reason,
        }),
      ),
    );

  const confirmRemove = (title: string, onConfirm: () => Promise<unknown>) =>
    Alert.alert(title, 'The schedule is recalculated without it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void onConfirm() },
    ]);

  return (
    <Page title="Correct loan" back={to.loan(loan.id)}>
      <Text variant="heading" as="h2">
        {loan.name}
      </Text>
      <Segmented
        label="Correction type"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setError(null);
          setFields({});
        }}
        options={[
          { value: 'balance', label: 'Lender balance' },
          { value: 'terms', label: 'Rate / EMI change' },
        ]}
      />

      {tab === 'balance' ? (
        <Stack gap={space.lg}>
          <Text variant="label" color="textMuted">
            If your lender&apos;s app or statement shows a different outstanding principal, enter it here. Payoff will follow the lender&apos;s figure from that date.
          </Text>
          <DateField label="Balance as of" value={date} onChange={setDate} minimumDate={loan.startDate} maximumDate={asOf} error={fields.asOfDate} />
          <MoneyField label="Outstanding principal per lender" value={balance} onChangeText={setBalance} error={fields.lenderBalance} />
          {calculated !== null ? (
            <Card>
              <KeyValue label="Payoff calculated" value={formatINR(calculated)} />
              {delta !== null ? (
                <KeyValue
                  label="Difference"
                  value={`${delta >= 0 ? '+' : '−'}${formatINR(Math.abs(delta))}`}
                  valueColor={delta === 0 ? 'textMuted' : delta > 0 ? 'warning' : 'success'}
                />
              ) : null}
            </Card>
          ) : null}
          <Stack gap={space.xs}>
            <Text variant="label" color="textMuted">
              Afterwards
            </Text>
            <Segmented
              label="Afterwards"
              value={thenKeep}
              onChange={setThenKeep}
              options={[
                { value: 'emi', label: 'Keep EMI' },
                { value: 'end_date', label: 'Keep end date' },
              ]}
            />
            <Text variant="caption" color="textFaint">
              {thenKeep === 'emi' ? 'The EMI stays the same and the number of EMIs adjusts.' : 'The loan ends on the same date and the EMI adjusts.'}
            </Text>
          </Stack>
          <ChipSelect label="Source" value={source} onChange={setSource} options={SOURCES} />
          <TextField label="Note (optional)" value={reason} onChangeText={setReason} />
          {error ? <Callout tone="danger">{error}</Callout> : null}
          <Button title="Save correction" onClick={() => void saveBalance()} loading={saving} disabled={lender === null} />
        </Stack>
      ) : (
        <Stack gap={space.lg}>
          <Text variant="label" color="textMuted">
            For a floating-rate change or a new EMI agreed with the lender. It applies from the first EMI cycle starting on or after the date.
          </Text>
          {loan.interestType === 'flat' ? <Callout tone="warning">Flat-rate loans can&apos;t take rate changes. Edit the loan instead.</Callout> : null}
          <DateField label="Effective from" value={date} onChange={setDate} minimumDate={loan.startDate} maximumDate={asOf} error={fields.effectiveDate} />
          <div className="two-col">
            <TextField label="New rate (optional)" suffix="%" inputMode="decimal" placeholder={String(loan.annualRate / 100)} value={rate} onChangeText={setRate} error={fields.newRate} />
            <MoneyField label="New EMI (optional)" value={emi} onChangeText={setEmi} error={fields.newEmi} />
          </div>
          <Text variant="caption" color="textFaint">
            Change only the rate to keep your EMI (tenure adjusts), or set both.
          </Text>
          <TextField label="Reason (optional)" placeholder="e.g. RBI repo rate change" value={reason} onChangeText={setReason} />
          {error ? <Callout tone="danger">{error}</Callout> : null}
          <Button title="Save change" onClick={() => void saveTerms()} loading={saving} disabled={loan.interestType === 'flat' || (!rate.trim() && !emi.trim())} />
        </Stack>
      )}

      {facts.adjustments.length > 0 || facts.termsChanges.length > 0 ? (
        <>
          <SectionHeader title="Recorded corrections" />
          <Card list>
            {facts.adjustments.map((a, i) => (
              <div key={a.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  title={`Lender balance ${formatINR(a.lenderBalance)}`}
                  subtitle={`${formatDate(a.asOfDate)}, ${a.thenKeep === 'emi' ? 'kept the EMI' : 'kept the end date'}${a.reason ? `. ${a.reason}` : ''}`}
                  right={
                    <Button title="Remove" size="sm" variant="ghost" onClick={() => confirmRemove('Remove this correction?', () => mutate((ctx) => deleteBalanceCorrection(ctx, a.id)))} />
                  }
                />
              </div>
            ))}
            {facts.termsChanges.map((t, i) => (
              <div key={t.id}>
                {i > 0 || facts.adjustments.length > 0 ? <Divider /> : null}
                <ListRow
                  title={[t.newRate !== null ? `Rate ${formatPercentBp(t.newRate)}` : null, t.newEmi !== null ? `EMI ${formatINR(t.newEmi)}` : null].filter(Boolean).join(', ')}
                  subtitle={`From ${formatDate(t.effectiveDate)}${t.reason ? `. ${t.reason}` : ''}`}
                  right={
                    <Button title="Remove" size="sm" variant="ghost" onClick={() => confirmRemove('Remove this change?', () => mutate((ctx) => deleteTermsChange(ctx, t.id, loan.id)))} />
                  }
                />
              </div>
            ))}
          </Card>
        </>
      ) : null}
    </Page>
  );
}
