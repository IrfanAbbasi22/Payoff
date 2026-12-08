'use client';

import { Fragment } from 'react';

import { to } from '@/config/routes';
import { formatINR, pluralize } from '@/utils/format';
import { Page } from '@/components/layout/Page';
import { RECORDS, SETTINGS, TOOLS, type MoreItem } from '@/components/layout/nav';
import { useAppStore } from '@/hooks/useAppStore';
import { Card, Divider, Icon, ListRow, SectionHeader } from '@/components/ui';

/** Phones: every page that isn't a bottom tab. The desktop sidebar lists the same ones. */
export default function MoreScreen() {
  const cashbooks = useAppStore((s) => s.cashbooks);
  const savings = useAppStore((s) => s.savings);
  const dues = useAppStore((s) => s.dues);
  const cards = useAppStore((s) => s.cards);

  // Each section's figure once it holds something; until then, what it's for.
  const now: Record<string, string | undefined> = {};
  const book = cashbooks.length === 1 ? cashbooks[0] : undefined;
  if (book) {
    const left = book.current.available;
    now[to.cashbook] = left < 0 ? `${book.business.name} is short by ${formatINR(-left)}` : `${formatINR(left)} available in ${book.business.name}`;
  } else if (cashbooks.length > 1) {
    now[to.cashbook] = pluralize(cashbooks.length, 'business', 'businesses');
  }
  if (savings.entries.length > 0) {
    const people = savings.summary.byPerson.filter((p) => p.total !== 0).length;
    now[to.savings] = people === 0 ? 'Nothing held right now' : `${formatINR(savings.summary.total)} held for ${pluralize(people, 'person', 'people')}`;
  }
  const { toMe, byMe } = dues.summary;
  const owed = [toMe.items.length > 0 ? `they owe you ${formatINR(toMe.left)}` : '', byMe.items.length > 0 ? `you owe ${formatINR(byMe.left)}` : '']
    .filter(Boolean)
    .join(', ');
  if (owed) now[to.dues] = owed.charAt(0).toUpperCase() + owed.slice(1);
  else if (dues.dues.length > 0) now[to.dues] = 'All settled';
  if (cards.cards.length > 0) now[to.cards] = `${formatINR(cards.summary.available)} available on ${pluralize(cards.cards.length, 'card')}`;

  const rows = (items: MoreItem[]) =>
    items.map((item, i) => (
      <Fragment key={item.href}>
        {i > 0 ? <Divider /> : null}
        <ListRow
          href={item.href}
          left={
            <span className="empty-icon" style={{ width: 40, height: 40, borderRadius: 20 }}>
              <Icon name={item.icon} />
            </span>
          }
          title={item.label}
          subtitle={now[item.href] ?? item.about}
        />
      </Fragment>
    ));

  return (
    <Page title="More" large sync>
      <Card list>{rows(RECORDS)}</Card>
      <SectionHeader title="Tools" />
      <Card list>{rows(TOOLS)}</Card>
      <Card list>{rows([SETTINGS])}</Card>
    </Page>
  );
}
