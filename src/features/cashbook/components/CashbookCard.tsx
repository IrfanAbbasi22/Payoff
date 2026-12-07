'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { CashbookState } from '@/types/cashbook';
import { formatDate, formatINR } from '@/utils/format';
import { Amount, Card, Row, Stack, Text, space } from '@/components/ui';

/** A business's cash at a glance on the Dashboard, with the two everyday actions. */
export function CashbookCard({ book }: { book: CashbookState }) {
  const s = book.current;
  return (
    <Card>
      <Stack gap={space.md}>
        <Link href={to.business(book.business.id)} className="stack" style={{ gap: 2, color: 'inherit', textDecoration: 'none' }}>
          <Row justify="space-between" gap={space.md}>
            <Text variant="heading" numberOfLines={1}>
              {book.business.name}
            </Text>
            <Text variant="caption" color="textMuted">
              {`Cycle from ${formatDate(s.cycle.openedOn, 'd MMM')}`}
            </Text>
          </Row>
          <Amount paise={s.available} variant="title" decimals="auto" />
          <Text variant="caption" color="textMuted">
            {s.available < 0 ? `Short by ${formatINR(-s.available)}` : 'Available'}
          </Text>
        </Link>
        <div className="two-col" style={{ gap: space.sm }}>
          <Link href={to.newEntry({ cycleId: s.cycle.id, kind: 'in' })} className="btn btn-secondary btn-sm">
            Add takings
          </Link>
          <Link href={to.newEntry({ cycleId: s.cycle.id, kind: 'out' })} className="btn btn-secondary btn-sm">
            Add expense
          </Link>
        </div>
      </Stack>
    </Card>
  );
}
