'use client';

import { to } from '@/config/routes';
import type { DueSummary } from '@/types/dues';
import { formatDate, formatINR, pluralize } from '@/utils/format';
import { ListRow, Stack, Text } from '@/components/ui';

/** One line on where a due stands: "3 of 12 received, next ₹2,000 on 5 Feb", "Due 15 Jan, moved once", "Overdue by 3 days". */
export function dueStatusLine(s: DueSummary): string {
  const { due } = s;
  if (s.status === 'settled') {
    return due.settledOn ? `Settled on ${formatDate(due.settledOn, 'd MMM')}${s.forgiven > 0 ? `, ${formatINR(s.forgiven)} forgiven` : ''}` : 'Fully paid';
  }
  if (s.status === 'overdue') return `Overdue by ${pluralize(-(s.daysLeft ?? 0), 'day')}`;
  if (due.kind === 'instalments') {
    const next = s.nextDue ? `, next ${formatINR(s.nextDue.amount)} ${s.status === 'due_today' ? 'today' : `on ${formatDate(s.nextDue.date, 'd MMM')}`}` : '';
    return `${s.receivedCount} of ${s.emiCount} received${next}`;
  }
  const moved = s.changes.length === 0 ? '' : s.changes.length === 1 ? ', moved once' : `, moved ${s.changes.length} times`;
  const verb = due.direction === 'to_me' ? 'Due' : 'Pay by';
  return s.status === 'due_today' ? `${verb} today${moved}` : `${verb} ${formatDate(due.dueOn!, 'd MMM')}${moved}`;
}

export function DueRow({ s }: { s: DueSummary }) {
  const overdue = s.status === 'overdue';
  return (
    <ListRow
      href={to.due(s.due.id)}
      title={s.due.personName}
      subtitle={
        <Stack gap={0}>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {s.due.title}
          </Text>
          <Text variant="caption" color={overdue ? 'danger' : 'textMuted'}>
            {dueStatusLine(s)}
          </Text>
        </Stack>
      }
      right={
        <Stack gap={0} style={{ alignItems: 'flex-end' }}>
          <Text variant="bodyStrong" numeric>
            {formatINR(s.status === 'settled' ? s.paid : s.left)}
          </Text>
          <Text variant="caption" color="textMuted">
            {s.status === 'settled' ? (s.due.direction === 'to_me' ? 'received' : 'paid') : 'left'}
          </Text>
        </Stack>
      }
    />
  );
}
