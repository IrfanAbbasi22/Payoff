'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { formatDate, formatINR } from '@/utils/format';
import { Card, Divider, EmptyState, ListRow, Stack, Text, space } from '@/components/ui';

export default function CashbookListScreen() {
  const books = useAppStore((s) => s.cashbooks);
  if (books.length === 0) {
    return (
      <Page title="Cash book" back={to.dashboard}>
        <EmptyState
          icon="receipt"
          title="Keep a business's cash book"
          body="Record each day's takings and the expenses. Payoff adds them up, carries the balance from one cash count to the next and shows what's available."
          action={
            <Link href={to.newBusiness} className="btn btn-primary">
              Create a business
            </Link>
          }
        />
      </Page>
    );
  }
  return (
    <Page title="Cash book" back={to.dashboard}>
      <Stack gap={space.lg}>
        <Card list>
          {books.map((b, i) => (
            <div key={b.business.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow
                href={to.business(b.business.id)}
                title={b.business.name}
                subtitle={`Cycle from ${formatDate(b.current.cycle.openedOn, 'd MMM')}`}
                right={
                  <Text variant="bodyStrong" numeric>
                    {formatINR(b.current.available)}
                  </Text>
                }
              />
            </div>
          ))}
        </Card>
        <Link href={to.newBusiness} className="btn btn-secondary">
          Create another business
        </Link>
      </Stack>
    </Page>
  );
}
