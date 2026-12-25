'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { TargetsState } from '@/types/targets';
import { formatINR, pluralize } from '@/utils/format';
import { Amount, Card, ProgressBar, Row, Stack, Text, space } from '@/components/ui';
import { trackLine } from '../utils/targets';

/** Savings targets on the Dashboard when there are no loans (with loans, the hero carries one line instead). */
export function TargetsCard({ targets }: { targets: TargetsState }) {
  const { totals } = targets;
  return (
    <Card>
      <Link href={to.targets} className="stack" style={{ gap: space.sm, color: 'inherit', textDecoration: 'none' }}>
        <Row justify="space-between" gap={space.md}>
          <Text variant="heading">Savings targets</Text>
          <Text variant="caption" color="textMuted">
            {pluralize(totals.activeCount, 'active target')}
          </Text>
        </Row>
        <Stack gap={0}>
          <Text variant="caption" color="textMuted">
            Saved
          </Text>
          <Amount paise={totals.saved} variant="title" decimals="auto" />
        </Stack>
        <ProgressBar value={totals.progress} height={6} label={`${Math.round(totals.progress * 100)}% of every target saved`} />
        <Row justify="space-between" gap={space.md}>
          <Text color="textMuted" numeric>{`of ${formatINR(totals.total)}`}</Text>
          <Text numeric>{trackLine(totals.behind)}</Text>
        </Row>
      </Link>
    </Card>
  );
}
