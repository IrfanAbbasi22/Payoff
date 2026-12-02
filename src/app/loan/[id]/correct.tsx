import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { BalanceAdjustment, ISODate } from '../../../domain/types';
import { isValidISODate } from '../../../engine/dates';
import { toPaise } from '../../../domain/validation';
import { formatDate, formatINR, formatPercentBp } from '../../../lib/format';
import { parseAmount, parsePercent } from '../../../lib/parse';
import {
  calculatedBalanceOn,
  deleteBalanceCorrection,
  deleteTermsChange,
  recordBalanceCorrection,
  recordTermsChange,
  ServiceError,
} from '../../../services';
import { mutate, useAppStore, useLoanState } from '../../../stores/appStore';
import {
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
  Screen,
  SectionHeader,
  Segmented,
  Stack,
  Text,
  TextField,
  space,
} from '../../../ui';
import { Alert } from '../../../platform/alert';

const SOURCES: { value: BalanceAdjustment['source']; label: string }[] = [
  { value: 'app_screenshot', label: 'Lender app' },
  { value: 'statement', label: 'Statement' },
  { value: 'foreclosure_letter', label: 'Foreclosure letter' },
  { value: 'other', label: 'Other' },
];

export default function CorrectLoanScreen() {
  const params = useLocalSearchParams<{ id: string; tab?: string }>();
  const state = useLoanState(params.id);
  const asOf = useAppStore((s) => s.asOf);
  const [tab, setTab] = useState<'balance' | 'terms'>(params.tab === 'terms' ? 'terms' : 'balance');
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
    () => (state && validDate && validDate >= state.loan.startDate && validDate <= asOf ? calculatedBalanceOn(state, validDate, asOf) : null),
    [state, validDate, asOf],
  );

  if (!state) return <EmptyState icon="alert-circle-outline" title="Loan not found" />;
  const { loan, facts } = state;
  const lender = parseAmount(balance);
  const delta = lender !== null && calculated !== null ? toPaise(balance) - calculated : null;

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setFields({});
    setSaving(true);
    try {
      await fn();
      router.back();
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

  const confirmRemove = (title: string, onConfirm: () => Promise<void>) =>
    Alert.alert(title, 'The schedule is recalculated without it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void onConfirm() },
    ]);

  return (
    <Screen>
      <Text variant="heading">{loan.name}</Text>
      <Segmented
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
            If your lender's app or statement shows a different outstanding principal, enter it here. Payoff will follow the lender's figure from that date.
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
          <Button title="Save correction" onPress={() => void saveBalance()} loading={saving} disabled={lender === null} />
        </Stack>
      ) : (
        <Stack gap={space.lg}>
          <Text variant="label" color="textMuted">
            For a floating-rate change or a new EMI agreed with the lender. It applies from the first EMI cycle starting on or after the date.
          </Text>
          {loan.interestType === 'flat' ? <Callout tone="warning">Flat-rate loans can't take rate changes. Edit the loan instead.</Callout> : null}
          <DateField label="Effective from" value={date} onChange={setDate} minimumDate={loan.startDate} maximumDate={asOf} error={fields.effectiveDate} />
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <View style={{ flex: 1 }}>
              <TextField label="New rate (optional)" suffix="%" keyboardType="decimal-pad" placeholder={String(loan.annualRate / 100)} value={rate} onChangeText={setRate} error={fields.newRate} />
            </View>
            <View style={{ flex: 1 }}>
              <MoneyField label="New EMI (optional)" value={emi} onChangeText={setEmi} error={fields.newEmi} />
            </View>
          </View>
          <Text variant="caption" color="textFaint">
            Change only the rate to keep your EMI (tenure adjusts), or set both.
          </Text>
          <TextField label="Reason (optional)" placeholder="e.g. RBI repo rate change" value={reason} onChangeText={setReason} />
          {error ? <Callout tone="danger">{error}</Callout> : null}
          <Button title="Save change" onPress={() => void saveTerms()} loading={saving} disabled={loan.interestType === 'flat' || (!rate.trim() && !emi.trim())} />
        </Stack>
      )}

      {facts.adjustments.length > 0 || facts.termsChanges.length > 0 ? (
        <>
          <SectionHeader title="Recorded corrections" />
          <Card padded={false} style={{ paddingHorizontal: space.md }}>
            {facts.adjustments.map((a, i) => (
              <View key={a.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  title={`Lender balance ${formatINR(a.lenderBalance)}`}
                  subtitle={`${formatDate(a.asOfDate)} · ${a.thenKeep === 'emi' ? 'kept EMI' : 'kept end date'}${a.reason ? ` · ${a.reason}` : ''}`}
                  right={<Button title="Remove" size="sm" variant="ghost" onPress={() => confirmRemove('Remove this correction?', () => mutate((ctx) => deleteBalanceCorrection(ctx, a.id)))} />}
                />
              </View>
            ))}
            {facts.termsChanges.map((t, i) => (
              <View key={t.id}>
                {i > 0 || facts.adjustments.length > 0 ? <Divider /> : null}
                <ListRow
                  title={[t.newRate !== null ? `Rate ${formatPercentBp(t.newRate)}` : null, t.newEmi !== null ? `EMI ${formatINR(t.newEmi)}` : null].filter(Boolean).join(' · ')}
                  subtitle={`From ${formatDate(t.effectiveDate)}${t.reason ? ` · ${t.reason}` : ''}`}
                  right={<Button title="Remove" size="sm" variant="ghost" onPress={() => confirmRemove('Remove this change?', () => mutate((ctx) => deleteTermsChange(ctx, t.id, loan.id)))} />}
                />
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
