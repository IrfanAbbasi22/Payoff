import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { SectionList, View } from 'react-native';

import type { ISODate } from '../../domain/types';
import { addMonthsClamped } from '../../engine/dates';
import { PAYMENT_MODES } from '../../features/PaymentForm';
import { formatDate, formatINR, formatMonth } from '../../lib/format';
import type { StoredPayment } from '../../db/repositories/facts';
import { useAppStore } from '../../stores/appStore';
import { Badge, ChipSelect, EmptyState, Fab, ListRow, Row, Stack, Text, TextField, space, useColors } from '../../ui';

type Range = 'month' | '3m' | 'year' | 'all';
type Kind = 'all' | 'full' | 'partial' | 'charges';

interface Item {
  payment: StoredPayment;
  loanName: string;
  partial: boolean;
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
        out.push({ payment: p, loanName: l.loan.name, partial: !!row && p.amount < row.emi });
      }
    }
    return out.sort((a, b) => (a.payment.paidOn < b.payment.paidOn ? 1 : a.payment.paidOn > b.payment.paidOn ? -1 : b.payment.createdAt.localeCompare(a.payment.createdAt)));
  }, [loans]);

  const from: ISODate | null =
    range === 'month' ? (`${asOf.slice(0, 7)}-01` as ISODate) : range === '3m' ? addMonthsClamped(asOf, -3, Number(asOf.slice(8))) : range === 'year' ? (`${asOf.slice(0, 4)}-01-01` as ISODate) : null;

  const filtered = items.filter(({ payment: p, loanName, partial }) => {
    if (loanId !== 'all' && p.loanId !== loanId) return false;
    if (from && p.paidOn < from) return false;
    if (kind === 'full' && partial) return false;
    if (kind === 'partial' && !partial) return false;
    if (kind === 'charges' && p.charges === 0) return false;
    const q = query.trim().toLowerCase();
    if (q) {
      const hay = [loanName, p.reference ?? '', p.notes ?? '', String(p.amount / 100), `emi ${p.installmentSeq}`].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sections = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const it of filtered) {
      const key = it.payment.paidOn.slice(0, 7);
      map.set(key, [...(map.get(key) ?? []), it]);
    }
    return [...map.entries()].map(([key, data]) => ({ key, title: formatMonth(`${key}-01`), total: data.reduce((s, d) => s + d.payment.amount, 0), data }));
  }, [filtered]);

  const total = filtered.reduce((s, i) => s + i.payment.amount, 0);
  const charges = filtered.reduce((s, i) => s + i.payment.charges, 0);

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
        keyExtractor={(i) => i.payment.id}
        contentContainerStyle={{ padding: space.lg, paddingBottom: 120 }}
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
              onPress={() => router.push(`/payment/${item.payment.id}`)}
              title={`${item.loanName} · EMI ${item.payment.installmentSeq}`}
              subtitle={`${formatDate(item.payment.paidOn)} · ${PAYMENT_MODES.find((m) => m.value === item.payment.mode)?.label ?? ''}${item.payment.reference ? ` · ${item.payment.reference}` : ''}`}
              right={
                <Stack gap={4} style={{ alignItems: 'flex-end' }}>
                  <Text variant="bodyStrong" numeric>
                    {formatINR(item.payment.amount)}
                  </Text>
                  {item.partial ? <Badge label="Partial" fg="warning" bg="warningSoft" /> : null}
                  {item.payment.charges ? (
                    <Text variant="caption" color="danger" numeric>
                      +{formatINR(item.payment.charges)} charges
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
