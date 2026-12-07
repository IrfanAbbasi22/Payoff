'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { formatINR } from '@/utils/format';
import { Amount, Card, Divider, EmptyState, ListRow, SectionHeader, Stack, Text, space } from '@/components/ui';

function Actions() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: space.sm }}>
      <Link href={to.newMoney({ kind: 'in' })} className="btn btn-primary btn-sm">
        Add money
      </Link>
      <Link href={to.newMoney({ kind: 'out' })} className="btn btn-secondary btn-sm">
        Take out
      </Link>
      <Link href={to.newMoney({ kind: 'move' })} className="btn btn-secondary btn-sm">
        Move
      </Link>
    </div>
  );
}

export default function SavingsScreen() {
  const savings = useAppStore((s) => s.savings);
  const { summary } = savings;

  if (savings.entries.length === 0) {
    return (
      <Page title="Savings" back={to.dashboard}>
        <EmptyState
          icon="wallet"
          title="Know where every rupee is kept"
          body="Record money kept in places like the locker, wallet or bank, grouped by whose money it is. Payoff adds it all up for each person and each place."
          action={
            <Link href={to.newMoney({ kind: 'in' })} className="btn btn-primary">
              Add money
            </Link>
          }
        />
      </Page>
    );
  }

  const places = summary.byPlace;
  return (
    <Page title="Savings" back={to.dashboard}>
      <section className="hero" aria-label="Savings in total">
        <Stack gap={6}>
          <Amount paise={summary.total} variant="hero" decimals="auto" as="p" />
          <Text variant="label" color="onHeroMuted">
            in total, across every place.
          </Text>
        </Stack>
      </section>
      <Actions />

      <SectionHeader title="People" />
      {summary.byPerson.map((p) => (
        <Card key={p.person.id} list>
          <ListRow
            href={to.person(p.person.id)}
            title={p.person.name}
            right={
              <Text variant="bodyStrong" numeric>
                {formatINR(p.total)}
              </Text>
            }
          />
          {p.places.map((h) => (
            <div key={h.item.id}>
              <Divider />
              <ListRow
                href={to.place(h.item.id)}
                title={
                  <Text color="textMuted" numberOfLines={1}>
                    {h.item.name}
                  </Text>
                }
                right={
                  <Text numeric color="textMuted">
                    {formatINR(h.balance)}
                  </Text>
                }
              />
            </div>
          ))}
        </Card>
      ))}

      {places.length > 0 ? (
        <>
          <SectionHeader title="By place" />
          <Card list>
            {places.map((p, i) => (
              <div key={p.place.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  href={to.place(p.place.id)}
                  title={p.place.name}
                  subtitle={p.people.length > 0 ? p.people.map((h) => `${h.item.name} ${formatINR(h.balance)}`).join(', ') : 'Empty'}
                  right={
                    <Text variant="bodyStrong" numeric>
                      {formatINR(p.total)}
                    </Text>
                  }
                />
              </div>
            ))}
          </Card>
        </>
      ) : null}
    </Page>
  );
}
