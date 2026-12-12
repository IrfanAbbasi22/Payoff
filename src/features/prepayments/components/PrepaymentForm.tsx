import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import type { ISODate, PrepaymentImpact } from '@/types/domain';
import { isValidISODate } from '@/lib/engine/dates';
import { prepaymentFormSchema, prepaymentFormToInput, type PrepaymentFormValues, type PrepaymentInput } from '../schemas/prepaymentSchemas';
import { toPaise, parseAmount } from '@/utils/parse';
import { formatDate, formatINR, formatMonths } from '@/utils/format';
import { maxPrepayment, previewPrepayment, type RecordPrepaymentOptions } from '../services/prepaymentService';
import { ServiceError } from '@/lib/serviceContext';
import { type LoanState } from '@/features/loans/services/loanService';
import { Button, Callout, Card, ChipSelect, DateField, MoneyField, NotesField, SectionHeader, Segmented, Stack, Text, TextField, space, Alert, focusFirstInvalid } from '@/components/ui';
import { to } from '@/config/routes';
import { useNav } from '@/hooks/useNav';
import { ImpactTable } from './ImpactTable';

export const PREPAY_MODES = [
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
] as const;

export function emptyPrepaymentForm(loanId: string, asOf: ISODate): PrepaymentFormValues {
  return { loanId, effectiveDate: asOf, amount: '', fee: '', strategy: 'reduce_tenure', mode: 'upi', reference: '', notes: '' };
}

export function PrepaymentForm({ state, initial, asOf, editingId, submitLabel, onSubmit }: {
  state: LoanState;
  initial: PrepaymentFormValues;
  asOf: ISODate;
  editingId?: string;
  submitLabel: string;
  onSubmit: (input: PrepaymentInput, opts: RecordPrepaymentOptions) => Promise<void>;
}) {
  const { control, handleSubmit, setError, setValue, formState } = useForm<PrepaymentFormValues>({
    resolver: zodResolver(prepaymentFormSchema),
    defaultValues: initial,
    mode: 'onTouched',
  });
  const nav = useNav();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const v = useWatch({ control }) as PrepaymentFormValues;
  const amountRs = parseAmount(v.amount ?? '');
  const feeRs = parseAmount(v.fee ?? '') ?? 0;
  const date = v.effectiveDate && isValidISODate(v.effectiveDate) ? (v.effectiveDate as ISODate) : null;

  const max = useMemo(() => (date && date >= state.loan.startDate ? maxPrepayment(state, date, asOf, editingId) : null), [state, date, asOf, editingId]);

  const preview = useMemo((): PrepaymentImpact | null => {
    if (!date || !amountRs || amountRs <= 0 || date < state.loan.startDate || date > asOf) return null;
    const amount = toPaise(String(amountRs));
    if (max !== null && amount >= max) return null;
    try {
      return previewPrepayment(state, { effectiveDate: date, amount, fee: toPaise(String(feeRs)) }, asOf, editingId);
    } catch {
      return null;
    }
  }, [state, date, amountRs, feeRs, asOf, editingId, max]);

  const clears = max !== null && amountRs !== null && toPaise(String(amountRs)) >= max;

  const save = async (values: PrepaymentFormValues, opts: RecordPrepaymentOptions) => {
    setFormError(null);
    setSubmitting(true);
    try {
      await onSubmit(prepaymentFormToInput(values), opts);
    } catch (e) {
      if (e instanceof ServiceError && e.code === 'POSSIBLE_DUPLICATE') {
        Alert.alert('Possible duplicate', `${e.message}. Save it anyway?`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save anyway', onPress: () => void save(values, { allowPossibleDuplicate: true }) },
        ]);
      } else if (e instanceof ServiceError) {
        setFormError(e.message);
        for (const [field, message] of Object.entries(e.fields)) {
          if (field in values) setError(field as keyof PrepaymentFormValues, { message });
        }
      } else {
        setFormError(e instanceof Error ? e.message : 'Could not save');
      }
    } finally {
      setSubmitting(false);
    }
  };
  const submit = handleSubmit((values) => save(values, {}), focusFirstInvalid);
  const err = (name: keyof PrepaymentFormValues) => formState.errors[name]?.message;
  const chosen = preview ? (v.strategy === 'reduce_emi' ? preview.reduceEmi : preview.reduceTenure) : null;

  return (
    <form
      className="stack"
      style={{ gap: space.lg }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Text variant="heading">{state.loan.name}</Text>
      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <MoneyField
            label="Prepayment amount"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('amount')}
            hint={max !== null ? `Outstanding principal on that date: ${formatINR(max)}` : undefined}
          />
        )}
      />
      <ChipSelect
        value={null}
        onChange={(x) => setValue('amount', x, { shouldValidate: true })}
        options={['10000', '25000', '50000'].map((x) => ({ value: x, label: `₹${Number(x).toLocaleString('en-IN')}` }))}
      />
      <Controller
        control={control}
        name="effectiveDate"
        render={({ field }) => (
          <DateField
            label="Date paid"
            value={field.value}
            onChange={field.onChange}
            minimumDate={state.loan.startDate}
            maximumDate={asOf}
            error={err('effectiveDate')}
          />
        )}
      />
      <Controller
        control={control}
        name="strategy"
        render={({ field }) => (
          <Stack gap={space.xs}>
            <Text variant="label" color="textMuted">
              After the prepayment
            </Text>
            <Segmented
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: 'reduce_tenure', label: 'Reduce tenure' },
                { value: 'reduce_emi', label: 'Reduce EMI' },
              ]}
            />
          </Stack>
        )}
      />

      {clears ? (
        <Callout tone="info" title="This pays off the whole loan">
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              Use Close loan to record a full payoff with any foreclosure charges.
            </Text>
            <Button
              title="Close loan instead"
              size="sm"
              variant="secondary"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => nav.replace(to.closeLoan(state.loan.id, { amount: String((max ?? 0) / 100), date: date ?? asOf }))}
            />
          </Stack>
        </Callout>
      ) : null}

      {preview && chosen ? (
        <Stack gap={space.md}>
          <Card>
            <Stack gap={space.xs}>
              <Text variant="caption" color="textMuted">
                Estimated interest saved
              </Text>
              <Text variant="title" numeric color="success">
                {formatINR(chosen.interestSaved, { decimals: 'never' })}
              </Text>
              <Text variant="label" color="textMuted">
                {v.strategy === 'reduce_emi'
                  ? `EMI becomes ${formatINR(chosen.emi)} (${formatINR(chosen.emiSavedPerMonth)} less); ${chosen.remainingInstallments} EMIs left.`
                  : `EMI stays ${formatINR(chosen.emi)}; ${formatMonths(chosen.installmentsSaved)} sooner${chosen.closeDate ? `, last EMI ${formatDate(chosen.closeDate, 'MMM yyyy')}` : ''}.`}
              </Text>
            </Stack>
          </Card>
          <SectionHeader title="Compare" />
          <ImpactTable impact={preview} highlight={v.strategy} />
          {v.strategy === 'reduce_emi' && preview.reduceTenure.interestSaved > preview.reduceEmi.interestSaved ? (
            <Callout tone="info">
              {`Reducing tenure saves about ${formatINR(preview.reduceTenure.interestSaved - preview.reduceEmi.interestSaved, { decimals: 'never' })} more. Pick it unless you need the lower EMI. Check which option your lender applied.`}
            </Callout>
          ) : null}
        </Stack>
      ) : null}

      <Controller
        control={control}
        name="fee"
        render={({ field }) => (
          <MoneyField
            label="Prepayment charges (optional)"
            hint="Part-payment fee + GST; never reduces principal"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('fee')}
          />
        )}
      />
      <Controller
        control={control}
        name="mode"
        render={({ field }) => <ChipSelect label="Paid via" value={field.value} onChange={field.onChange} options={PREPAY_MODES} />}
      />
      <Controller
        control={control}
        name="reference"
        render={({ field }) => (
          <TextField
            label="Transaction reference (optional)"
            placeholder="UTR / UPI ref"
            autoCapitalize="characters"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('reference')}
          />
        )}
      />
      <Controller
        control={control}
        name="notes"
        render={({ field }) => <NotesField label="Notes (optional)" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('notes')} />}
      />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={submitting} disabled={clears} />
      {clears ? null : (
        <Text variant="caption" color="textFaint">
          Saving recalculates the schedule from this date. You can edit or delete it later.
        </Text>
      )}
    </form>
  );
}
