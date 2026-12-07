'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { SavingsState } from '@/types/savings';
import { formatINR } from '@/utils/format';
import { Amount, Card, Row, Stack, Text, space } from '@/components/ui';

const SHOWN = 3;

/** Savings at a glance on the Dashboard: the grand total and the first few people. */
export function SavingsCard({ savings }: { savings: SavingsState }) {
  const people = savings.summary.byPerson.filter((p) => p.total !== 0);
  return (
    <Card>
      <Link href={to.savings} className="stack" style={{ gap: space.sm, color: 'inherit', textDecoration: 'none' }}>
        <Row justify="space-between" gap={space.md}>
          <Text variant="heading">Savings</Text>
          <Text variant="caption" color="textMuted">
            {people.length === 0 ? 'Nothing held right now' : people.length === 1 ? 'Held for 1 person' : `Held for ${people.length} people`}
          </Text>
        </Row>
        <Amount paise={savings.summary.total} variant="title" decimals="auto" />
        <Stack gap={2}>
          {people.slice(0, SHOWN).map((p) => (
            <Row key={p.person.id} justify="space-between" gap={space.md}>
              <Text color="textMuted">{p.person.name}</Text>
              <Text numeric>{formatINR(p.total)}</Text>
            </Row>
          ))}
          {people.length > SHOWN ? (
            <Text variant="caption" color="textMuted">
              {`and ${people.length - SHOWN} more`}
            </Text>
          ) : null}
        </Stack>
      </Link>
    </Card>
  );
}
