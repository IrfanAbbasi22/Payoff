'use client';

import { useMemo, useState } from 'react';

import type { StoredPayment } from '@/lib/db/queries/facts';
import type { ISODate } from '@/types/domain';
import { addMonthsClamped } from '@/lib/engine/dates';
import { PAYMENT_MODES } from '@/features/payments/components/PaymentForm';
import { PREPAY_MODES } from '@/features/prepayments/components/PrepaymentForm';
import { formatDate, formatINR, formatMonth } from '@/utils/format';
import { notesToPlainText } from '@/utils/richText';
import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { Badge, Card, ChipSelect, Divider, EmptyState, Fab, ListRow, Row, Stack, Text, TextField, space } from '@/components/ui';

type Range = 'month' | '3m' | 'year' | 'all';
type Kind = 'all' | 'full' | 'partial' | 'prepayment' | 'charges';

/** One row in the unified history: an EMI payment or a prepayment. */
interface Item {
  key: string;
  type: 'emi' | 'prepayment';
  id: string;
  loanId: string;
  loanName: string;
  date: string;
  createdAt: string;
  amount: number;
  charges: number;
  mode: string;
  reference: string | null;
  notes: string | null;
  title: string;
  /** "EMI 3" or "Prepayment". */
  what: string;
  partial: boolean;
}

function emiItem(p: StoredPayment, loanName: string, partial: boolean): Item {
  return {
    key: `e-${p.id}`,
    type: 'emi',
    id: p.id,
    loanId: p.loanId,
    loanName,
    date: p.paidOn,
    createdAt: p.createdAt,
    amount: p.amount,
    charges: p.charges,
    mode: PAYMENT_MODES.find((m) => m.value === p.mode)?.label ?? '',
    reference: p.reference,
    notes: p.notes,
    title: loanName,
    what: `EMI ${p.installmentSeq}`,
    partial,
  };
}

export default function PaymentsScreen() {
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const [loanId, setLoanId] = useState<string>('all');
  const [range, setRange] = useState<Range>('all');
  const [kind, setKind] = useState<Kind>('all');
  const [query, setQuery] = useState('');

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    for (const l of loans) {
      for (const p of l.facts.payments) {
        const row = l.snapshot.schedule.find((r) => r.seq === p.installmentSeq);
        out.push(emiItem(p, l.loan.name, !!row && p.amount < row.emi));
      }
      for (const p of l.facts.prepayments) {
        out.push({
          key: `p-${p.id}`,
          type: 'prepayment',
          id: p.id,
          loanId: p.loanId,
          loanName: l.loan.name,
          date: p.effectiveDate,
          createdAt: '',
          amount: p.amount,
          charges: p.fee,
          mode: PREPAY_MODES.find((m) => m.value === p.mode)?.label ?? '',
          reference: p.reference,
          notes: p.notes,
          title: l.loan.name,
          what: 'Prepayment',
          partial: false,
        });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt.localeCompare(a.createdAt)));
  }, [loans]);

  const from: ISODate | null =
    range === 'month'
      ? (`${asOf.slice(0, 7)}-01` as ISODate)
      : range === '3m'
        ? addMonthsClamped(asOf, -3, Number(asOf.slice(8)))
        : range === 'year'
          ? (`${asOf.slice(0, 4)}-01-01` as ISODate)
          : null;

  const q = query.trim().toLowerCase();
  const filtered = items.filter((it) => {
    if (loanId !== 'all' && it.loanId !== loanId) return false;
    if (from && it.date < from) return false;
    if (kind === 'full' && (it.type !== 'emi' || it.partial)) return false;
    if (kind === 'partial' && !it.partial) return false;
    if (kind === 'prepayment' && it.type !== 'prepayment') return false;
    if (kind === 'charges' && it.charges === 0) return false;
    if (q) {
      const hay = [it.title, it.reference ?? '', notesToPlainText(it.notes), String(it.amount / 100), it.mode].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sections = (() => {
    const map = new Map<string, Item[]>();
    for (const it of filtered) {
      const key = it.date.slice(0, 7);
      map.set(key, [...(map.get(key) ?? []), it]);
    }
    return [...map.entries()].map(([key, data]) => ({ key, title: formatMonth(`${key}-01`), total: data.reduce((s, d) => s + d.amount, 0), data }));
  })();

  const total = filtered.reduce((s, i) => s + i.amount, 0);
  const charges = filtered.reduce((s, i) => s + i.charges, 0);
  const canRecord = loans.some((l) => l.loan.status === 'active');

  return (
    <Page title="Payments" large sync fab={canRecord ? <Fab href={to.newPayment()} label="Record payment" /> : null}>
      <Stack gap={space.md}>
        <TextField label="Search" type="search" placeholder="Loan, reference, amount…" value={query} onChangeText={setQuery} />
        <ChipSelect
          value={loanId}
          onChange={setLoanId}
          options={[{ value: 'all', label: 'All loans' }, ...loans.map((l) => ({ value: l.loan.id as string, label: l.loan.name }))]}
        />
        <ChipSelect
          value={range}
          onChange={setRange}
          options={[
            { value: 'month', label: 'This month' },
            { value: '3m', label: 'Last 3 months' },
            { value: 'year', label: 'This year' },
            { value: 'all', label: 'All time' },
          ]}
        />
        <ChipSelect
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: 'All types' },
            { value: 'full', label: 'Full EMI' },
            { value: 'partial', label: 'Partial' },
            { value: 'prepayment', label: 'Prepayments' },
            { value: 'charges', label: 'With charges' },
          ]}
        />
        <Row justify="space-between">
          <Text variant="label" color="textMuted">
            {filtered.length} payment{filtered.length === 1 ? '' : 's'}
            {charges ? `, including ${formatINR(charges)} in charges` : ''}
          </Text>
          <Text variant="bodyStrong" numeric>
            {formatINR(total)}
          </Text>
        </Row>
      </Stack>

      {sections.length === 0 ? (
        <EmptyState
          icon="receipt"
          title={items.length === 0 ? 'No payments yet' : 'Nothing matches these filters'}
          body={items.length === 0 ? 'Record an EMI payment and it shows up here with its full history.' : undefined}
        />
      ) : (
        sections.map((section) => (
          <section key={section.key}>
            <Row justify="space-between" style={{ paddingBottom: space.xs }}>
              <Text variant="bodyStrong" as="h2">
                {section.title}
              </Text>
              <Text variant="caption" color="textMuted" numeric>
                {formatINR(section.total)}
              </Text>
            </Row>
            <Card list>
              {section.data.map((item, i) => (
                <div key={item.key}>
                  {i > 0 ? <Divider /> : null}
                  <ListRow
                    href={item.type === 'emi' ? to.payment(item.id) : to.prepayment(item.id)}
                    title={item.title}
                    subtitle={`${item.what}, ${formatDate(item.date)}${item.mode ? ` (${item.mode})` : ''}${item.reference ? `, ref. ${item.reference}` : ''}`}
                    right={
                      <Stack gap={4} style={{ alignItems: 'flex-end' }}>
                        <Text variant="bodyStrong" numeric>
                          {formatINR(item.amount)}
                        </Text>
                        {item.partial ? <Badge label="Partial" fg="warning" bg="warningSoft" icon="ellipse" /> : null}
                        {item.type === 'prepayment' ? <Badge label="Prepayment" fg="primary" bg="primarySoft" /> : null}
                        {item.charges ? (
                          <Text variant="caption" color="textMuted" numeric>
                            +{formatINR(item.charges)} charges
                          </Text>
                        ) : null}
                      </Stack>
                    }
                  />
                </div>
              ))}
            </Card>
          </section>
        ))
      )}
    </Page>
  );
}
