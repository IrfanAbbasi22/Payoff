import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';

import type { ISODate } from '../../domain/types';
import { addMonthsClamped } from '../../engine/dates';
import { PAYMENT_MODES } from '../../features/PaymentForm';
import { PREPAY_MODES } from '../../features/PrepaymentForm';
import { formatDate, formatINR, formatMonth } from '../../lib/format';
import type { StoredPayment } from '../../db/repositories/facts';
import { useAppStore } from '../../stores/appStore';
import { Badge, ChipSelect, EmptyState, Fab, ListRow, Row, Stack, Text, TextField, WIDE, space, useColors } from '../../ui';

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
    title: `${loanName} · EMI ${p.installmentSeq}`,
    partial,
  };
}

export default function PaymentsScreen() {
  const c = useColors();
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
          title: `${l.loan.name} · Prepayment`,
          partial: false,
        });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt.localeCompare(a.createdAt)));
  }, [loans]);

  const from: ISODate | null =
    range === 'month' ? (`${asOf.slice(0, 7)}-01` as ISODate) : range === '3m' ? addMonthsClamped(asOf, -3, Number(asOf.slice(8))) : range === 'year' ? (`${asOf.slice(0, 4)}-01-01` as ISODate) : null;

  const filtered = items.filter((it) => {
    if (loanId !== 'all' && it.loanId !== loanId) return false;
    if (from && it.date < from) return false;
    if (kind === 'full' && (it.type !== 'emi' || it.partial)) return false;
    if (kind === 'partial' && !it.partial) return false;
    if (kind === 'prepayment' && it.type !== 'prepayment') return false;
    if (kind === 'charges' && it.charges === 0) return false;
    const q = query.trim().toLowerCase();
    if (q) {
      const hay = [it.title, it.reference ?? '', it.notes ?? '', String(it.amount / 100), it.mode].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sections = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const it of filtered) {
      const key = it.date.slice(0, 7);
      map.set(key, [...(map.get(key) ?? []), it]);
    }
    return [...map.entries()].map(([key, data]) => ({ key, title: formatMonth(`${key}-01`), total: data.reduce((s, d) => s + d.amount, 0), data }));
  }, [filtered]);

  const total = filtered.reduce((s, i) => s + i.amount, 0);
  const charges = filtered.reduce((s, i) => s + i.charges, 0);

  const header = (
    <Stack gap={space.md} style={{ paddingBottom: space.md }}>
      <TextField label="Search" placeholder="Loan, reference, amount…" value={query} onChangeText={setQuery} autoCorrect={false} />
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
          {charges ? ` · ${formatINR(charges)} charges` : ''}
        </Text>
        <Text variant="bodyStrong" numeric>
          {formatINR(total)}
        </Text>
      </Row>
    </Stack>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SectionList
        sections={sections}
        keyExtractor={(i) => i.key}
        contentContainerStyle={[{ padding: space.lg, paddingBottom: 120 }, WIDE]}
        ListHeaderComponent={header}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={
          <EmptyState
            icon="receipt-outline"
            title={items.length === 0 ? 'No payments yet' : 'Nothing matches these filters'}
            body={items.length === 0 ? 'Record an EMI payment and it shows up here with its full history.' : undefined}
          />
        }
        renderSectionHeader={({ section }) => (
          <Row justify="space-between" style={{ paddingTop: space.md, paddingBottom: space.xs }}>
            <Text variant="overline" color="textMuted">
              {section.title}
            </Text>
            <Text variant="caption" color="textMuted" numeric>
              {formatINR(section.total)}
            </Text>
          </Row>
        )}
        renderItem={({ item }) => (
          <View style={{ backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: space.md, marginBottom: space.xs }}>
            <ListRow
              onPress={() => router.push(item.type === 'emi' ? `/payment/${item.id}` : `/prepayment/${item.id}`)}
              title={item.title}
              subtitle={`${formatDate(item.date)} · ${item.mode}${item.reference ? ` · ${item.reference}` : ''}`}
              right={
                <Stack gap={4} style={{ alignItems: 'flex-end' }}>
                  <Text variant="bodyStrong" numeric>
                    {formatINR(item.amount)}
                  </Text>
                  {item.partial ? <Badge label="Partial" fg="warning" bg="warningSoft" /> : null}
                  {item.type === 'prepayment' ? <Badge label="Prepayment" fg="success" bg="successSoft" /> : null}
                  {item.charges ? (
                    <Text variant="caption" color="danger" numeric>
                      +{formatINR(item.charges)} charges
                    </Text>
                  ) : null}
                </Stack>
              }
            />
          </View>
        )}
      />
      {loans.some((l) => l.loan.status === 'active') ? <Fab onPress={() => router.push('/payment/new')} label="Record payment" /> : null}
    </View>
  );
}
