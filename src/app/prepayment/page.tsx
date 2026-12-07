'use client';

import Link from 'next/link';
import { useState } from 'react';

import { PREPAY_MODES, PrepaymentForm } from '@/features/prepayments/components/PrepaymentForm';
import { formatDate, formatINR, formatMonths } from '@/utils/format';
import { to } from '@/config/routes';
import { useNav, useParam } from '@/hooks/useNav';
import { deletePrepayment, updatePrepayment } from '@/features/prepayments/services/prepaymentService';
import { HeaderAction, Page } from '@/components/layout/Page';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { Alert, Button, Card, Divider, EmptyState, KeyValue, Text, space } from '@/components/ui';

export default function PrepaymentDetailScreen() {
  const id = useParam('id');
  const loans = useAppStore((s) => s.loans);
  const asOf = useAppStore((s) => s.asOf);
  const nav = useNav();
  const [editing, setEditing] = useState(false);
  const state = loans.find((l) => l.facts.prepayments.some((p) => p.id === id));
  const p = state?.facts.prepayments.find((x) => x.id === id);
  if (!state || !p) {
    return (
      <Page title="Prepayment" back={to.payments}>
        <EmptyState icon="trending-down" title="Prepayment not found" body="It may have been deleted." />
      </Page>
    );
  }
  const effect = state.snapshot.prepaymentEffects.find((e) => e.prepaymentId === p.id);
  const canEdit = state.loan.status === 'active';

  if (editing) {
    return (
      <Page title="Edit prepayment" back={to.payments} actions={<HeaderAction label="Cancel" onClick={() => setEditing(false)} />}>
        <PrepaymentForm
          state={state}
          asOf={asOf}
          editingId={p.id}
          submitLabel="Save changes"
          initial={{
            loanId: p.loanId,
            effectiveDate: p.effectiveDate,
            amount: String(p.amount / 100),
            fee: p.fee ? String(p.fee / 100) : '',
            strategy: p.strategy,
            mode: p.mode,
            reference: p.reference ?? '',
            notes: p.notes ?? '',
          }}
          onSubmit={async (input, opts) => {
            await mutate((ctx) => updatePrepayment(ctx, p.id, input, opts));
            setEditing(false);
          }}
        />
        <Button title="Cancel" variant="ghost" onClick={() => setEditing(false)} />
      </Page>
    );
  }

  return (
    <Page title="Prepayment" back={to.payments} actions={canEdit ? <HeaderAction label="Edit" ariaLabel="Edit prepayment" onClick={() => setEditing(true)} /> : null}>
      <Card>
        <Text variant="caption" color="textMuted">
          {state.loan.name}, {p.strategy === 'reduce_emi' ? 'to lower the EMI' : 'to shorten the loan'}
        </Text>
        <Text variant="display" numeric style={{ margin: `${space.sm}px 0` }}>
          {formatINR(p.amount)}
        </Text>
        <Text variant="label" color="textMuted">
          Paid {formatDate(p.effectiveDate)}
        </Text>
      </Card>
      {effect ? (
        <Card>
          <KeyValue
            label="Principal before → after"
            value={`${formatINR(effect.principalBefore, { decimals: 'never' })} → ${formatINR(effect.principalAfter, { decimals: 'never' })}`}
          />
          <KeyValue label="EMI before → after" value={`${formatINR(effect.emiBefore)} → ${formatINR(effect.emiAfter)}`} />
          <KeyValue label="EMIs left before → after" value={`${effect.remainingBefore} → ${effect.remainingAfter}`} />
          {effect.remainingBefore > effect.remainingAfter ? <KeyValue label="Tenure cut" value={formatMonths(effect.remainingBefore - effect.remainingAfter)} /> : null}
          <Divider style={{ margin: `${space.sm}px 0` }} />
          <KeyValue label="Interest saved (est.)" value={formatINR(effect.interestSaved, { decimals: 'never' })} valueColor="success" />
          <Text variant="caption" color="textFaint" style={{ marginTop: space.xs }}>
            Compared with the same loan without this prepayment, counting earlier prepayments.
          </Text>
        </Card>
      ) : null}
      <Card>
        <KeyValue label="Charges" value={p.fee ? formatINR(p.fee) : '—'} />
        <KeyValue label="Paid via" value={PREPAY_MODES.find((m) => m.value === p.mode)?.label ?? p.mode} />
        <KeyValue label="Reference" value={p.reference ?? '—'} />
        {p.notes ? <KeyValue label="Notes" value={p.notes} /> : null}
      </Card>
      <Link href={to.loan(state.loan.id)} className="btn btn-secondary">
        Open loan
      </Link>
      {canEdit ? (
        <Button
          title="Delete prepayment"
          variant="danger"
          onClick={() =>
            Alert.alert('Delete this prepayment?', 'The schedule is recalculated without it. The activity log keeps a record.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => void mutate((ctx) => deletePrepayment(ctx, p.id)).then(() => nav.back(to.payments)) },
            ])
          }
        />
      ) : null}
    </Page>
  );
}
