'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { CardsState } from '@/types/cards';
import { formatINR, pluralize } from '@/utils/format';
import { Amount, Card, Row, Stack, Text, space } from '@/components/ui';

/** Credit cards at a glance on the Dashboard: what's available across every card, the total limit and what's outstanding. */
export function CardsCard({ cards }: { cards: CardsState }) {
  const { summary } = cards;
  return (
    <Card>
      <Link href={to.cards} className="stack" style={{ gap: space.sm, color: 'inherit', textDecoration: 'none' }}>
        <Row justify="space-between" gap={space.md}>
          <Text variant="heading">Credit cards</Text>
          <Text variant="caption" color="textMuted">
            {pluralize(cards.cards.length, 'card')}
          </Text>
        </Row>
        <Stack gap={0}>
          <Text variant="caption" color="textMuted">
            Available
          </Text>
          <Amount paise={summary.available} variant="title" decimals="auto" />
        </Stack>
        <Stack gap={2}>
          <Row justify="space-between" gap={space.md}>
            <Text color="textMuted">Total limit</Text>
            <Text numeric>{formatINR(summary.limit)}</Text>
          </Row>
          <Row justify="space-between" gap={space.md}>
            <Text color="textMuted">Outstanding</Text>
            <Text numeric>{formatINR(summary.outstanding)}</Text>
          </Row>
          {summary.overLimit > 0 ? (
            <Row justify="space-between" gap={space.md}>
              <Text color="danger">Over limit</Text>
              <Text color="danger" numeric>
                {formatINR(summary.overLimit)}
              </Text>
            </Row>
          ) : null}
        </Stack>
      </Link>
    </Card>
  );
}
