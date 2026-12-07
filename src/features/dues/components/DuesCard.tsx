'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { DuesState } from '@/types/dues';
import { formatINR } from '@/utils/format';
import { Card, Row, Stack, Text, space } from '@/components/ui';
import { dueStatusLine } from './DueRow';

/** Dues at a glance on the Dashboard: both totals and the most urgent item. */
export function DuesCard({ dues }: { dues: DuesState }) {
  const { toMe, byMe } = dues.summary;
  // The most urgent open item across both groups: overdue first, then the soonest date.
  const urgent = [...toMe.items, ...byMe.items].sort((a, b) => (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999))[0];
  return (
    <Card>
      <Link href={to.dues} className="stack" style={{ gap: space.sm, color: 'inherit', textDecoration: 'none' }}>
        <Text variant="heading">Dues</Text>
        <Row justify="space-between" gap={space.md}>
          <Stack gap={0}>
            <Text variant="caption" color="textMuted">
              They owe you
            </Text>
            <Text variant="title" numeric>
              {formatINR(toMe.left)}
            </Text>
          </Stack>
          <Stack gap={0} style={{ alignItems: 'flex-end' }}>
            <Text variant="caption" color="textMuted">
              You owe
            </Text>
            <Text variant="title" numeric>
              {formatINR(byMe.left)}
            </Text>
          </Stack>
        </Row>
        {urgent ? (
          <Text variant="caption" color={urgent.status === 'overdue' ? 'danger' : 'textMuted'}>
            {`${urgent.due.personName}, ${urgent.due.title}: ${dueStatusLine(urgent)}`}
          </Text>
        ) : null}
      </Link>
    </Card>
  );
}
