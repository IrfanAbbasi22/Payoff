import { StyleSheet, View } from 'react-native';

import type { PrepaymentImpact, PrepayStrategy } from '../domain/types';
import { formatDate, formatINR } from '../lib/format';
import { Card, Text, space } from '../ui';

/** "Now vs reduce EMI vs reduce tenure" comparison, shared by the simulator and the prepayment form. */
export function ImpactTable({ impact, highlight }: { impact: PrepaymentImpact; highlight?: PrepayStrategy }) {
  const { before, reduceEmi: e, reduceTenure: t } = impact;
  const money = (p: number) => formatINR(p, { decimals: 'never' });
  const month = (d: string | null) => (d ? formatDate(d, 'MMM yy') : '—');
  const rows: [string, string, string, string][] = [
    ['Outstanding', money(before.outstanding), money(e.outstandingAfter), money(t.outstandingAfter)],
    ['Monthly EMI', formatINR(before.emi), formatINR(e.emi), formatINR(t.emi)],
    ['EMIs left', String(before.remainingInstallments), String(e.remainingInstallments), String(t.remainingInstallments)],
    ['Last EMI on', month(before.closeDate), month(e.closeDate), month(t.closeDate)],
    ['Interest left', money(before.interestRemaining), money(e.interestRemaining), money(t.interestRemaining)],
    ['Interest saved', '—', money(e.interestSaved), money(t.interestSaved)],
  ];
  if (impact.fee > 0) rows.push(['Net of charges', '—', money(impact.netBenefit.reduceEmi), money(impact.netBenefit.reduceTenure)]);
  const col = highlight === 'reduce_emi' ? 2 : highlight === 'reduce_tenure' ? 3 : -1;
  return (
    <Card padded={false}>
      <View style={[styles.tr, styles.th]}>
        {['', 'Now', 'Reduce EMI', 'Reduce tenure'].map((h, i) => (
          <Text
            key={i}
            variant="caption"
            color={i === col ? 'primary' : 'textMuted'}
            style={[styles.td, i === 0 && styles.first, { fontWeight: '600' }]}
            align={i === 0 ? 'left' : 'right'}
          >
            {h}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r[0]} style={styles.tr}>
          {r.map((cell, i) => (
            <Text
              key={i}
              variant="caption"
              numeric
              color={r[0].startsWith('Interest saved') && i > 0 && cell !== '—' ? 'success' : i === 0 ? 'textMuted' : 'text'}
              style={[styles.td, i === 0 && styles.first, i === col && { fontWeight: '600' }]}
              align={i === 0 ? 'left' : 'right'}
            >
              {cell}
            </Text>
          ))}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  tr: { flexDirection: 'row', paddingHorizontal: space.md, paddingVertical: 10 },
  th: { paddingBottom: 6 },
  td: { flex: 1 },
  first: { flex: 1.1 },
});
