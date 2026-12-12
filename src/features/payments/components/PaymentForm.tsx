import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import type { ISODate } from '@/types/domain';
import { paymentFormSchema, paymentFormToInput, type PaymentFormValues, type PaymentInput } from '../schemas/paymentSchemas';
import { formatDate, formatINR } from '@/utils/format';
import { parseAmount } from '@/utils/parse';
import { ServiceError } from '@/lib/serviceContext';
import { type LoanState } from '@/features/loans/services/loanService';
import { type RecordPaymentOptions } from '../services/paymentService';
import { Button, Callout, ChipSelect, DateField, MoneyField, NotesField, SectionHeader, Stack, Text, TextField, space, Alert, focusFirstInvalid } from '@/components/ui';

export const PAYMENT_MODES = [
  { value: 'auto_debit', label: 'Auto-debit' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'other', label: 'Other' },
] as const;

export function PaymentForm({ loans, initial, asOf, editingId, submitLabel, onSubmit }: {
  loans: LoanState[];
  initial: PaymentFormValues;
  asOf: ISODate;
  /** Payment being edited: its own amount does not count toward "already paid". */
  editingId?: string;
  submitLabel: string;
  onSubmit: (input: PaymentInput, opts: RecordPaymentOptions) => Promise<void>;
}) {
  const { control, handleSubmit, setValue, setError, formState } = useForm<PaymentFormValues>({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: initial,
    mode: 'onTouched',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const v = useWatch({ control }) as PaymentFormValues;

  const loan = loans.find((l) => l.loan.id === v.loanId);
  const installments = useMemo(() => {
    if (!loan) return [];
    return loan.snapshot.schedule
      .map((r) => {
        const own = editingId ? loan.facts.payments.find((p) => p.id === editingId && p.installmentSeq === r.seq)?.amount ?? 0 : 0;
        return { row: r, due: r.emi - (r.paidAmount - own) };
      })
      .filter((x) => x.due > 0 || String(x.row.seq) === initial.installmentSeq);
  }, [loan, editingId, initial.installmentSeq]);
  const selected = installments.find((x) => String(x.row.seq) === v.installmentSeq);
  const amount = parseAmount(v.amount ?? '') ?? 0;
  const left = selected ? selected.due - Math.round(amount * 100) : 0;

  const pickInstallment = (seq: string) => {
    setValue('installmentSeq', seq, { shouldValidate: true });
    const inst = installments.find((x) => String(x.row.seq) === seq);
    if (inst && !editingId) setValue('amount', String(inst.due / 100), { shouldValidate: true });
  };

  const save = async (values: PaymentFormValues, opts: RecordPaymentOptions) => {
    setFormError(null);
    setSubmitting(true);
    try {
      await onSubmit(paymentFormToInput(values), opts);
    } catch (e) {
      if (e instanceof ServiceError && e.code === 'POSSIBLE_DUPLICATE') {
        Alert.alert('Possible duplicate', `${e.message}. Save it anyway?`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save anyway', onPress: () => void save(values, { allowPossibleDuplicate: true }) },
        ]);
      } else if (e instanceof ServiceError) {
        setFormError(e.message);
        for (const [field, message] of Object.entries(e.fields)) {
          if (field in values) setError(field as keyof PaymentFormValues, { message });
        }
      } else {
        setFormError(e instanceof Error ? e.message : 'Could not save');
      }
    } finally {
      setSubmitting(false);
    }
  };
  const submit = handleSubmit((values) => save(values, {}), focusFirstInvalid);
  const err = (name: keyof PaymentFormValues) => formState.errors[name]?.message;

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
      {!editingId ? (
        <Controller
          control={control}
          name="loanId"
          render={({ field }) => (
            <ChipSelect
              label="Loan"
              value={field.value || null}
              error={err('loanId')}
              options={loans.filter((l) => l.loan.status === 'active').map((l) => ({ value: l.loan.id as string, label: l.loan.name }))}
              onChange={(id) => {
                field.onChange(id);
                const next = loans.find((l) => l.loan.id === id)?.snapshot.schedule.find((r) => r.status !== 'paid');
                setValue('installmentSeq', next ? String(next.seq) : '');
                if (next) setValue('amount', String(next.dueAmount / 100));
              }}
            />
          )}
        />
      ) : (
        <Text variant="heading">{loan?.loan.name}</Text>
      )}

      {loan ? (
        <Stack gap={space.sm}>
          <SectionHeader title="EMI" />
          {installments.length === 0 ? (
            <Callout tone="success">Every EMI on this loan is fully paid.</Callout>
          ) : (
            <ChipSelect
              value={v.installmentSeq || null}
              error={err('installmentSeq')}
              onChange={pickInstallment}
              options={installments.slice(0, 8).map((x) => ({
                value: String(x.row.seq),
                label: `EMI ${x.row.number}, ${formatDate(x.row.dueDate, 'd MMM')}${x.row.pastDue ? ' (overdue)' : ''}`,
              }))}
            />
          )}
          {selected ? (
            <Text variant="caption" color="textMuted">
              EMI {formatINR(selected.row.emi)}
              {selected.row.emi !== selected.due ? `, ${formatINR(selected.row.emi - selected.due)} already paid` : ''}, due {formatDate(selected.row.dueDate)}
            </Text>
          ) : null}
        </Stack>
      ) : null}

      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <MoneyField
            label="Amount paid"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('amount')}
            hint={
              selected && amount > 0
                ? left > 0
                  ? `Partial payment: ${formatINR(left)} will still be due`
                  : left === 0
                    ? 'Clears this EMI'
                    : `More than the ${formatINR(selected.due)} due. Record extra money as a prepayment.`
                : undefined
            }
          />
        )}
      />
      <Controller
        control={control}
        name="paidOn"
        render={({ field }) => <DateField label="Payment date" value={field.value} onChange={field.onChange} maximumDate={asOf} error={err('paidOn')} />}
      />
      <Controller
        control={control}
        name="mode"
        render={({ field }) => <ChipSelect label="Paid via" value={field.value} onChange={field.onChange} options={PAYMENT_MODES} />}
      />
      <Controller
        control={control}
        name="charges"
        render={({ field }) => (
          <MoneyField
            label="Late fee / bounce charges (optional)"
            hint="Tracked separately; never reduces principal"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('charges')}
          />
        )}
      />
      <Controller
        control={control}
        name="reference"
        render={({ field }) => (
          <TextField label="Transaction reference (optional)" placeholder="UTR / UPI ref" autoCapitalize="characters" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('reference')} />
        )}
      />
      <Controller
        control={control}
        name="notes"
        render={({ field }) => <NotesField label="Notes (optional)" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('notes')} />}
      />
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button type="submit" title={submitLabel} loading={submitting} disabled={!loan || installments.length === 0} />
    </form>
  );
}

