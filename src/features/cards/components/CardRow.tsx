'use client';

import { to } from '@/config/routes';
import type { CardSummary } from '@/types/cards';
import { formatDate, formatINR } from '@/utils/format';
import { ListRow, ProgressBar, Stack, Text } from '@/components/ui';

/** One card: what's available, how much of the limit is used, and when the outstanding was last updated. */
export function CardRow({ s }: { s: CardSummary }) {
  const { card } = s;
  const over = s.overLimit > 0;
  return (
    <ListRow
      href={to.editCard(card.id)}
      title={card.name}
      subtitle={
        <Stack gap={6}>
          <Text variant="caption" color={over ? 'danger' : 'textMuted'} numeric>
            {over ? `Over limit by ${formatINR(s.overLimit)}` : `${formatINR(s.available)} available of ${formatINR(card.limit)}`}
          </Text>
          <ProgressBar value={s.used} height={6} label={`${card.name}: ${Math.round(s.used * 100)}% of the limit used`} />
          <Text variant="caption" color="textMuted" numeric>
            {`${formatINR(card.outstanding)} outstanding, updated ${formatDate(card.outstandingOn, 'd MMM')}`}
          </Text>
        </Stack>
      }
    />
  );
}
