'use client';

import { useMemo, useState } from 'react';

import type { BasisPoints, ISODate, Paise, PrepaymentImpact } from '@/types/domain';
import { addMonthsClamped } from '@/lib/engine/dates';
import { checkTerms } from '@/lib/engine/emi';
import { simulatePrepayment } from '@/lib/engine/prepayment';
import { ImpactTable } from '@/features/prepayments/components/ImpactTable';
import { formatDate, formatINR, formatMonths } from '@/utils/format';
import { to } from '@/config/routes';
import { parseAmount, parseInteger, parsePercent } from '@/utils/parse';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { Callout, Card, ChipSelect, MoneyField, SectionHeader, Segmented, Stack, Text, TextField, space } from '@/components/ui';

export default function SimulatorScreen() {
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const candidates = loans.filter((l) => l.loan.status === 'active' && l.loan.interestType === 'reducing' && l.snapshot.outstanding > 0);
  const first = candidates[0];

  const fromLoan = (id: string) => {
    const l = candidates.find((x) => x.loan.id === id);
    if (!l) return null;
    const next = l.snapshot.schedule.find((r) => r.status !== 'paid' && r.dueDate >= asOf) ?? l.snapshot.schedule.find((r) => r.status !== 'paid');
    return {
      outstanding: String(l.snapshot.outstanding / 100),
      rate: String(l.loan.annualRate / 100),
      emi: String((l.snapshot.currentEmi || l.loan.emi) / 100),
      months: String(Math.max(1, l.snapshot.remainingInstallments)),
      nextDue: next?.dueDate ?? addMonthsClamped(asOf, 1, l.loan.emiDay),
      emiDay: l.loan.emiDay,
    };
  };

  const [source, setSource] = useState<string>(first?.loan.id ?? 'custom');
  const [form, setForm] = useState(
    () =>
      (first && fromLoan(first.loan.id)) || {
        outstanding: '200000',
        rate: '18',
        emi: '8328',
        months: '30',
        nextDue: addMonthsClamped(asOf, 1, Number(asOf.slice(8))),
        emiDay: Number(asOf.slice(8)),
      },
  );
  const [prepay, setPrepay] = useState('30000');
  const [fee, setFee] = useState('');
  const [view, setView] = useState<'reduce_emi' | 'reduce_tenure'>('reduce_tenure');

  const result = useMemo((): { impact: PrepaymentImpact; mismatch: boolean } | { error: string } => {
    const outstanding = parseAmount(form.outstanding);
    const rate = parsePercent(form.rate);
    const emi = parseAmount(form.emi);
    const months = parseInteger(form.months);
    const amount = parseAmount(prepay);
    if (!outstanding || outstanding <= 0) return { error: 'Enter the outstanding principal.' };
    if (rate === null || rate > 100) return { error: 'Enter an interest rate between 0 and 100%.' };
    if (!emi) return { error: 'Enter the current EMI.' };
    if (!months || months > 480) return { error: 'Enter the remaining months (1 to 480).' };
    if (!amount) return { error: 'Enter a prepayment amount.' };
    if (amount >= outstanding) return { error: 'That clears the loan. Use a smaller amount to compare options.' };
    if ((outstanding * rate) / 1200 >= emi) return { error: 'The EMI does not cover the monthly interest.' };
    const toP = (n: number) => Math.round(n * 100) as Paise;
    const annualRate = Math.round(rate * 100) as BasisPoints;
    const impact = simulatePrepayment({
      outstanding: toP(outstanding),
      annualRate,
      emi: toP(emi),
      remainingMonths: months,
      prepayment: toP(amount),
      fee: toP(parseAmount(fee) ?? 0),
      nextDueDate: form.nextDue as ISODate,
      emiDay: form.emiDay,
    });
    const check = checkTerms({ principal: toP(outstanding), annualRate, tenureMonths: months, emi: toP(emi), interestType: 'reducing', emiRounding: 'rupee' });
    return { impact, mismatch: check.mismatch };
  }, [form, prepay, fee]);

  const set = (key: 'outstanding' | 'rate' | 'emi' | 'months') => (value: string) => {
    setSource('custom');
    setForm((f) => ({ ...f, [key]: value }));
  };

  return (
    <Page title="Prepayment simulator" back={to.dashboard}>
      <Callout tone="info">Experiment freely. Nothing here changes your loans.</Callout>

      {candidates.length > 0 ? (
        <ChipSelect
          label="Start from"
          value={source}
          onChange={(id) => {
            setSource(id);
            const f = fromLoan(id);
            if (f) setForm(f);
          }}
          options={[...candidates.map((l) => ({ value: l.loan.id as string, label: l.loan.name })), { value: 'custom', label: 'Custom' }]}
        />
      ) : null}

      <SectionHeader title="Current loan" />
      <MoneyField label="Outstanding principal" value={form.outstanding} onChangeText={set('outstanding')} />
      <div className="two-col">
        <TextField label="Interest rate" suffix="%" inputMode="decimal" value={form.rate} onChangeText={set('rate')} />
        <TextField label="Months left" inputMode="numeric" value={form.months} onChangeText={set('months')} />
      </div>
      <MoneyField label="Current EMI" value={form.emi} onChangeText={set('emi')} />

      <SectionHeader title="Prepayment" />
      <MoneyField label="Prepayment amount" value={prepay} onChangeText={setPrepay} />
      <ChipSelect
        value={null}
        onChange={(v) => setPrepay(v)}
        options={['10000', '25000', '50000', '100000'].map((v) => ({ value: v, label: `+ ${formatINR(Number(v) * 100)}` }))}
      />
      <MoneyField label="Prepayment charges (optional)" hint="Fee + GST your lender charges; it reduces the net benefit" value={fee} onChangeText={setFee} />

      {'error' in result ? <Callout tone="warning">{result.error}</Callout> : <Results impact={result.impact} mismatch={result.mismatch} view={view} setView={setView} />}
    </Page>
  );
}

function Results({ impact, mismatch, view, setView }: {
  impact: PrepaymentImpact;
  mismatch: boolean;
  view: 'reduce_emi' | 'reduce_tenure';
  setView: (v: 'reduce_emi' | 'reduce_tenure') => void;
}) {
  const { before, reduceEmi: e, reduceTenure: t } = impact;
  const s = view === 'reduce_emi' ? e : t;
  const better = t.interestSaved >= e.interestSaved ? 'reduce_tenure' : 'reduce_emi';
  const diff = Math.abs(t.interestSaved - e.interestSaved);
  return (
    <Stack gap={space.lg}>
      {mismatch ? (
        <Callout tone="warning">
          This EMI doesn&apos;t match the principal, rate and months entered, so &quot;before&quot; figures follow your EMI. Results are still comparable.
        </Callout>
      ) : null}

      <Segmented
        label="Prepayment option"
        value={view}
        onChange={setView}
        options={[
          { value: 'reduce_tenure', label: 'Reduce tenure' },
          { value: 'reduce_emi', label: 'Reduce EMI' },
        ]}
      />
      <Card>
        <Stack gap={space.sm}>
          <Text variant="caption" color="textMuted">
            Estimated interest saved
          </Text>
          <Text variant="display" numeric color="success">
            {formatINR(s.interestSaved, { decimals: 'never' })}
          </Text>
          {view === 'reduce_emi' ? (
            <Text color="textMuted">
              {`EMI drops from ${formatINR(before.emi)} to ${formatINR(s.emi)} (${formatINR(s.emiSavedPerMonth)} less each month). The loan still ends ${s.closeDate ? formatDate(s.closeDate, 'MMM yyyy') : ''}.`}
            </Text>
          ) : (
            <Text color="textMuted">
              {`EMI stays ${formatINR(s.emi)}. You finish ${formatMonths(s.installmentsSaved)} earlier${s.closeDate ? `, in ${formatDate(s.closeDate, 'MMM yyyy')}` : ''}; the last EMI is ${formatINR(s.lastEmi)}.`}
            </Text>
          )}
          {impact.fee > 0 ? (
            <Text variant="label" color="textMuted">
              After {formatINR(impact.fee)} charges: net benefit{' '}
              {formatINR(view === 'reduce_emi' ? impact.netBenefit.reduceEmi : impact.netBenefit.reduceTenure, { decimals: 'never' })}
            </Text>
          ) : null}
        </Stack>
      </Card>

      <SectionHeader title="Side by side" />
      <ImpactTable impact={impact} highlight={view} />
      <Callout tone="success" title={better === 'reduce_tenure' ? 'Reducing tenure saves more' : 'Reducing EMI saves more'}>
        {better === 'reduce_tenure'
          ? `About ${formatINR(diff, { decimals: 'never' })} more interest saved than reducing the EMI. Choose "Reduce EMI" only if you need the ${formatINR(e.emiSavedPerMonth)}/month of cash flow.`
          : `About ${formatINR(diff, { decimals: 'never' })} more interest saved than reducing tenure.`}
      </Callout>
      <Text variant="caption" color="textFaint">
        Estimates assume the prepayment is made right after your last EMI and every later EMI is paid on time. Your lender&apos;s figures may differ slightly.
      </Text>
    </Stack>
  );
}
