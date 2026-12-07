'use client';

import { to } from '@/config/routes';
import type { HistoryItem, SavingsState } from '@/types/savings';
import { formatDate, formatINR } from '@/utils/format';
import { Card, Divider, ListRow, Text } from '@/components/ui';

/**
 * A person's or a place's history, newest first. On a person page the detail
 * is the place; on a place page, the person. Amounts carry + or − when money
 * came in or went out of what the page is about.
 */
export function HistoryList({ items, savings, context }: { items: HistoryItem[]; savings: SavingsState; context: { personId?: string; placeId?: string } }) {
  const personName = (id: string) => savings.people.find((p) => p.id === id)?.name ?? 'Someone';
  const placeName = (id: string) => savings.places.find((p) => p.id === id)?.name ?? 'Somewhere';
  if (items.length === 0) {
    return (
      <Card>
        <Text color="textMuted">Nothing recorded yet.</Text>
      </Card>
    );
  }
  return (
    <Card list>
      {items.map((item, i) => {
        let title: string;
        let detail: string;
        let sign: '+' | '−' | '';
        let first;
        if (item.kind === 'move') {
          const { from, to: dest } = item;
          first = from;
          title = 'Moved';
          detail =
            from.personId === dest.personId
              ? `${placeName(from.placeId)} to ${placeName(dest.placeId)}`
              : from.placeId === dest.placeId
                ? `${personName(from.personId)} to ${personName(dest.personId)}`
                : `${personName(from.personId)}'s ${placeName(from.placeId)} to ${personName(dest.personId)}'s ${placeName(dest.placeId)}`;
          const leaves = (context.personId && from.personId === context.personId && dest.personId !== context.personId) || (context.placeId && from.placeId === context.placeId && dest.placeId !== context.placeId);
          const arrives = (context.personId && dest.personId === context.personId && from.personId !== context.personId) || (context.placeId && dest.placeId === context.placeId && from.placeId !== context.placeId);
          sign = leaves ? '−' : arrives ? '+' : '';
        } else {
          first = item.entry;
          title = item.kind === 'in' ? 'Added' : 'Taken out';
          detail = context.personId ? placeName(item.entry.placeId) : personName(item.entry.personId);
          sign = item.kind === 'in' ? '+' : '−';
        }
        const subtitle = [detail, formatDate(first.entryDate, 'd MMM'), first.note].filter(Boolean).join(', ');
        return (
          <div key={first.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              href={to.money(first.id)}
              title={title}
              subtitle={subtitle}
              right={
                <Text variant="bodyStrong" numeric>
                  {`${sign}${formatINR(first.amount)}`}
                </Text>
              }
            />
          </div>
        );
      })}
    </Card>
  );
}
