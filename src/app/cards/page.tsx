'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { CardRow } from '@/features/cards/components/CardRow';
import { formatINR } from '@/utils/format';
import { Amount, Card, Divider, EmptyState, Row, Stack, Text, space } from '@/components/ui';

function AddCard({ centered }: { centered?: boolean }) {
  return (
    <Link href={to.newCard} className="btn btn-primary btn-sm" style={{ alignSelf: centered ? 'center' : 'flex-start' }}>
      Add a card
    </Link>
  );
}

export default function CardsScreen() {
  const { cards, summary } = useAppStore((s) => s.cards);

  if (cards.length === 0) {
    return (
      <Page title="Credit cards" back={to.dashboard}>
        <EmptyState
          icon="card"
          title="Keep an eye on your credit cards"
          body="Add each card with its limit and what you owe on it now. Payoff shows what's still available."
          action={<AddCard centered />}
        />
      </Page>
    );
  }

  return (
    <Page title="Credit cards" back={to.dashboard}>
      <section className="hero" aria-label="Available on your cards">
        <Stack gap={6}>
          <Text variant="label" color="onHeroMuted">
            Available
          </Text>
          <Amount paise={summary.available} variant="hero" decimals="auto" as="p" />
          <Row justify="space-between" gap={space.md} wrap>
            <Text variant="label" color="onHeroMuted">
              {`of ${formatINR(summary.limit)} total limit`}
            </Text>
            <Text variant="bodyStrong" color="onHero" numeric>
              {`${formatINR(summary.outstanding)} outstanding`}
            </Text>
          </Row>
          {summary.overLimit > 0 ? (
            <Text variant="label" color="onHero">
              {`Over limit by ${formatINR(summary.overLimit)}`}
            </Text>
          ) : null}
        </Stack>
      </section>
      <AddCard />
      <Card list>
        {summary.items.map((s, i) => (
          <div key={s.card.id}>
            {i > 0 ? <Divider /> : null}
            <CardRow s={s} />
          </div>
        ))}
      </Card>
    </Page>
  );
}
