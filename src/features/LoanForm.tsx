import { zodResolver } from '@hookform/resolvers/zod';
import { addMonths, format } from 'date-fns';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Pressable } from 'react-native';

import type { ISODate, Paise } from '../domain/types';
import { loanFormSchema, loanFormToInput, toPaise, type LoanFormValues, type LoanInput } from '../domain/validation';
import { dueDateFor, isValidISODate, parts } from '../engine/dates';
import { checkTerms, computeEmi } from '../engine/emi';
import { formatDate, formatINR, formatPercentBp } from '../lib/format';
import { parseAmount, parseInteger, parsePercent } from '../lib/parse';
import { ServiceError } from '../services';
import {
  Button,
  Callout,
  Card,
  ChipSelect,
  DateField,
  MoneyField,
  Row,
  SectionHeader,
  Stack,
  Text,
  TextField,
  space,
} from '../ui';

export function emptyLoanForm(today: ISODate): LoanFormValues {
  const first = format(addMonths(new Date(...ymd(today)), 1), 'yyyy-MM-dd');
  return {
    name: '',
    lender: '',
    category: 'personal',
    originalAmount: '',
    principal: '',
    annualRate: '',
    interestType: 'reducing',
    tenureMonths: '',
    emi: '',
    emiDay: String(parts(first as ISODate).d),
    startDate: today,
    firstEmiDate: first,
    emiRounding: 'rupee',
    prepayAccrual: 'daily',
    brokenPeriod: 'none',
    notes: '',
  };
}

function ymd(d: ISODate): [number, number, number] {
  const p = parts(d);
  return [p.y, p.m - 1, p.d];
}

const rupeesText = (paise: number) => String(paise / 100);

export function loanToForm(loan: LoanInput): LoanFormValues {
  return {
    name: loan.name,
    lender: loan.lender,
    category: loan.category,
    originalAmount: rupeesText(loan.originalAmount),
    principal: rupeesText(loan.principal),
    annualRate: String(loan.annualRate / 100),
    interestType: loan.interestType,
    tenureMonths: String(loan.tenureMonths),
    emi: rupeesText(loan.emi),
    emiDay: String(loan.emiDay),
    startDate: loan.startDate,
    firstEmiDate: loan.firstEmiDate,
    emiRounding: loan.emiRounding,
    prepayAccrual: loan.prepayAccrual,
    brokenPeriod: loan.brokenPeriod,
    notes: loan.notes ?? '',
  };
}

const LENDERS = ['Fibe', 'Navi', 'HDFC Bank', 'ICICI Bank', 'SBI', 'Axis Bank', 'Bajaj Finserv', 'KreditBee', 'MoneyView', 'Kotak'];

export function LoanForm({ initial, submitLabel, onSubmit, hasHistory }: {
  initial: LoanFormValues;
  submitLabel: string;
  onSubmit: (input: LoanInput) => Promise<void>;
  /** Editing a loan with payments: warn that terms changes re-project the schedule. */
  hasHistory?: boolean;
}) {
  const { control, handleSubmit, setValue, setError, getFieldState, formState } = useForm<LoanFormValues>({
    resolver: zodResolver(loanFormSchema),
    defaultValues: initial,
    mode: 'onTouched',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const v = useWatch({ control }) as LoanFormValues;

  // Live calculation from what has been typed so far.
  const calc = useMemo(() => {
    const principal = parseAmount(v.principal ?? '');
    const rate = parsePercent(v.annualRate ?? '');
    const n = parseInteger(v.tenureMonths ?? '');
    const emi = parseAmount(v.emi ?? '');
    if (!principal || rate === null || rate > 100 || !n || n > 480) return null;
    const terms = {
      principal: Math.round(principal * 100) as Paise,
      annualRate: Math.round(rate * 100) as never,
      tenureMonths: n,
      interestType: v.interestType,
      emiRounding: v.emiRounding,
    };
    const expected = computeEmi(terms.principal, terms.annualRate, n, v.emiRounding, v.interestType);
    const check = emi ? checkTerms({ ...terms, emi: Math.round(emi * 100) as Paise }) : null;
    const emiDay = parseInteger(v.emiDay ?? '');
    const endDate =
      isValidISODate(v.firstEmiDate ?? '') && emiDay ? dueDateFor(v.firstEmiDate as ISODate, emiDay, n) : null;
    return { expected, check, endDate };
  }, [v.principal, v.annualRate, v.tenureMonths, v.emi, v.interestType, v.emiRounding, v.firstEmiDate, v.emiDay]);

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    setSubmitting(true);
    try {
      await onSubmit(loanFormToInput(values));
    } catch (e) {
      if (e instanceof ServiceError) {
        setFormError(e.message);
        for (const [field, message] of Object.entries(e.fields)) {
          if (field in values) setError(field as keyof LoanFormValues, { message });
        }
      } else {
        setFormError(e instanceof Error ? e.message : 'Could not save');
      }
    } finally {
      setSubmitting(false);
    }
  });

  const err = (name: keyof LoanFormValues) => formState.errors[name]?.message;

  return (
    <Stack gap={space.lg}>
      <SectionHeader title="Loan" />
      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <TextField label="Loan name" placeholder="e.g. Fibe personal loan" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('name')} />
        )}
      />
      <Controller
        control={control}
        name="lender"
        render={({ field }) => (
          <Stack gap={space.sm}>
            <TextField label="Lender" placeholder="e.g. HDFC Bank" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('lender')} />
            <ChipSelect
              options={LENDERS.map((l) => ({ value: l, label: l }))}
              value={field.value}
              onChange={(l) => {
                field.onChange(l);
                if (!getFieldState('name').isDirty) setValue('name', l);
              }}
            />
          </Stack>
        )}
      />
      <Controller
        control={control}
        name="category"
        render={({ field }) => (
          <ChipSelect
            label="Category"
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: 'personal', label: 'Personal loan' },
              { value: 'credit_card', label: 'Credit card EMI' },
              { value: 'consumer', label: 'Consumer loan' },
              { value: 'other', label: 'Other' },
            ]}
          />
        )}
      />

      <SectionHeader title="Amounts" />
      <Controller
        control={control}
        name="originalAmount"
        render={({ field }) => (
          <MoneyField
            label="Sanctioned amount"
            value={field.value}
            onChangeText={(t) => {
              field.onChange(t);
              if (!getFieldState('principal').isDirty) setValue('principal', t);
            }}
            onBlur={field.onBlur}
            error={err('originalAmount')}
          />
        )}
      />
      <Controller
        control={control}
        name="principal"
        render={({ field }) => (
          <MoneyField
            label="Principal the EMI is calculated on"
            hint="Usually the same as sanctioned. Differs if the lender adds fees or insurance to the loan."
            value={field.value}
            onChangeText={(t) => field.onChange(t)}
            onBlur={field.onBlur}
            error={err('principal')}
          />
        )}
      />
      <Row gap={space.md} align="flex-start">
        <Controller
          control={control}
          name="annualRate"
          render={({ field }) => (
            <Stack style={{ flex: 1 }} gap={0}>
              <TextField label="Interest rate (p.a.)" suffix="%" keyboardType="decimal-pad" placeholder="18" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('annualRate')} />
            </Stack>
          )}
        />
        <Controller
          control={control}
          name="tenureMonths"
          render={({ field }) => (
            <Stack style={{ flex: 1 }} gap={0}>
              <TextField label="Tenure" suffix="months" keyboardType="number-pad" placeholder="24" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={err('tenureMonths')} />
            </Stack>
          )}
        />
      </Row>
      <Controller
        control={control}
        name="interestType"
        render={({ field }) => (
          <ChipSelect
            label="Interest type"
            value={field.value}
            onChange={field.onChange}
            options={[
              { value: 'reducing', label: 'Reducing balance' },
              { value: 'flat', label: 'Flat rate' },
            ]}
          />
        )}
      />
      <Controller
        control={control}
        name="emi"
        render={({ field }) => (
          <MoneyField
            label="Monthly EMI (as per lender)"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('emi')}
            hint={calc ? `Calculated from the terms: ${formatINR(calc.expected)}` : 'Enter principal, rate and tenure to see the calculated EMI'}
          />
        )}
      />
      {calc && !v.emi ? (
        <Button title={`Use ${formatINR(calc.expected)}`} variant="secondary" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => setValue('emi', String(calc.expected / 100), { shouldValidate: true, shouldDirty: true })} />
      ) : null}
      {calc?.check?.mismatch ? (
        <Callout tone="warning" title="Your EMI doesn't match these terms">
          <Stack gap={space.sm}>
            <Text variant="label" color="textMuted">
              {`${formatINR(toPaise(v.principal))} at ${v.annualRate}% for ${v.tenureMonths} months works out to ${formatINR(calc.check.expectedEmi)}. `}
              {calc.check.installmentsAtGivenEmi
                ? `At your EMI the loan would close in ${calc.check.installmentsAtGivenEmi} months.`
                : 'Your EMI does not cover the monthly interest.'}
              {' This often happens when fees, GST or broken-period interest are involved. Which figure should Payoff trust?'}
            </Text>
            <Row wrap gap={space.sm}>
              <Button
                title={`Use ${formatINR(calc.check.expectedEmi)}`}
                size="sm"
                variant="secondary"
                onPress={() => setValue('emi', String(calc.check!.expectedEmi / 100), { shouldValidate: true, shouldDirty: true })}
              />
              {calc.check.impliedRate !== null ? (
                <Button
                  title={`Keep my EMI, rate ${formatPercentBp(calc.check.impliedRate)}`}
                  size="sm"
                  variant="secondary"
                  onPress={() => setValue('annualRate', String(calc.check!.impliedRate! / 100), { shouldValidate: true, shouldDirty: true })}
                />
              ) : null}
            </Row>
          </Stack>
        </Callout>
      ) : null}

      <SectionHeader title="Dates" />
      <Controller
        control={control}
        name="startDate"
        render={({ field }) => <DateField label="Loan start (disbursal) date" value={field.value} onChange={field.onChange} error={err('startDate')} />}
      />
      <Controller
        control={control}
        name="firstEmiDate"
        render={({ field }) => (
          <DateField
            label="First EMI date"
            value={field.value}
            onChange={(d) => {
              field.onChange(d);
              setValue('emiDay', String(parts(d as ISODate).d), { shouldValidate: true });
            }}
            error={err('firstEmiDate')}
            hint={calc?.endDate ? `Last EMI on ${formatDate(calc.endDate)}` : undefined}
          />
        )}
      />
      <Controller
        control={control}
        name="emiDay"
        render={({ field }) => (
          <TextField
            label="EMI day of month"
            keyboardType="number-pad"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={err('emiDay')}
            hint="Set to 29, 30 or 31 if your EMI falls on the month end; shorter months use their last day."
          />
        )}
      />

      <Pressable onPress={() => setAdvanced((a) => !a)} accessibilityRole="button" hitSlop={8}>
        <Text variant="label" color="primary">
          {advanced ? 'Hide calculation settings' : 'Calculation settings'}
        </Text>
      </Pressable>
      {advanced ? (
        <Card>
          <Stack gap={space.lg}>
            <Controller
              control={control}
              name="emiRounding"
              render={({ field }) => (
                <ChipSelect
                  label="EMI rounding"
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: 'rupee', label: 'Nearest rupee' },
                    { value: 'paise', label: 'Exact (paise)' },
                  ]}
                />
              )}
            />
            <Controller
              control={control}
              name="prepayAccrual"
              render={({ field }) => (
                <ChipSelect
                  label="Prepayments mid-month take effect"
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: 'daily', label: 'From the payment date' },
                    { value: 'next_cycle', label: 'From the next EMI' },
                  ]}
                />
              )}
            />
            <Controller
              control={control}
              name="brokenPeriod"
              render={({ field }) => (
                <ChipSelect
                  label="Broken-period interest (gap before first EMI)"
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'added_to_first_emi', label: 'Added to first EMI' },
                    { value: 'paid_upfront', label: 'Deducted upfront' },
                  ]}
                />
              )}
            />
          </Stack>
        </Card>
      ) : null}

      <Controller
        control={control}
        name="notes"
        render={({ field }) => (
          <TextField label="Notes (optional)" placeholder="Loan account number, agreement details…" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} multiline />
        )}
      />

      {hasHistory ? (
        <Callout tone="info">Changing amounts, rate, tenure or dates recalculates the schedule. Recorded payments are kept as they are.</Callout>
      ) : null}
      {formError ? <Callout tone="danger">{formError}</Callout> : null}
      <Button title={submitLabel} onPress={() => void submit()} loading={submitting} />
    </Stack>
  );
}
