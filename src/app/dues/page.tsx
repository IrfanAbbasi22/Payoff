'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { DueRow } from '@/features/dues/components/DueRow';
import type { DueGroup } from '@/types/dues';
import { formatINR } from '@/utils/format';
import { Amount, Card, Divider, EmptyState, Row, SectionHeader, Stack, Text, space } from '@/components/ui';

function Group({ title, group, empty }: { title: string; group: DueGroup; empty: string }) {
  return (
    <>
      <SectionHeader title={title} />
      {group.items.length === 0 ? (
        <Card>
          <Text color="textMuted">{empty}</Text>
        </Card>
      ) : (
        <Card list>
          {group.items.map((s, i) => (
            <div key={s.due.id}>
              {i > 0 ? <Divider /> : null}
              <DueRow s={s} />
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

function Actions() {
  return (
    <div className="two-col" style={{ gap: space.sm }}>
      <Link href={to.newDue({ direction: 'to_me' })} className="btn btn-primary btn-sm">
        Someone owes me
      </Link>
      <Link href={to.newDue({ direction: 'by_me' })} className="btn btn-secondary btn-sm">
        I owe someone
      </Link>
    </div>
  );
}

export default function DuesScreen() {
  const dues = useAppStore((s) => s.dues);
  const { toMe, byMe, settled } = dues.summary;

  if (dues.dues.length === 0) {
    return (
      <Page title="Dues" back={to.dashboard}>
        <EmptyState
          icon="swap-vertical"
          title="Keep track of money owed"
          body="Money you lent or spent for someone, paid back in monthly EMIs or in one go, and money you owe someone. Payoff shows what's left and what's due next."
          action={<Actions />}
        />
      </Page>
    );
  }

  return (
    <Page title="Dues" back={to.dashboard}>
      <section className="hero" aria-label="Money owed">
        <Stack gap={6}>
          <Text variant="label" color="onHeroMuted">
            They owe you
          </Text>
          <Amount paise={toMe.left} variant="hero" decimals="auto" as="p" />
          <Row justify="space-between" gap={space.md}>
            <Text variant="label" color="onHeroMuted">
              {`of ${formatINR(toMe.total)} in all`}
            </Text>
            <Text variant="bodyStrong" color="onHero" numeric>
              {`You owe ${formatINR(byMe.left)}`}
            </Text>
          </Row>
        </Stack>
      </section>
      <Actions />
      <Group title="They owe you" group={toMe} empty="Nobody owes you anything right now." />
      <Group title="You owe" group={byMe} empty="You don't owe anyone right now." />
      {settled.length > 0 ? (
        <>
          <SectionHeader title="Settled" />
          <Card list>
            {settled.map((s, i) => (
              <div key={s.due.id}>
                {i > 0 ? <Divider /> : null}
                <DueRow s={s} />
              </div>
            ))}
          </Card>
        </>
      ) : null}
    </Page>
  );
}
