'use client';

import { to } from '@/config/routes';
import type { TargetSummary } from '@/types/targets';
import { formatINR } from '@/utils/format';
import { Badge, Icon, ListRow, ProgressBar, Row, Stack, Text } from '@/components/ui';
import { nextLine, TARGET_STATUS_BADGE } from '../utils/targets';

/** The target's icon on its colour. Decorative: the name is always beside it. */
export function TargetMark({ s }: { s: Pick<TargetSummary['target'], 'color' | 'icon'> }) {
  return (
    <span className="target-mark note-paper" data-color={s.color} aria-hidden="true">
      <Icon name={s.icon} size={18} />
    </span>
  );
}

/** One target in the list: saved of the total, the bar, the next deposit and the status. */
export function TargetRow({ s }: { s: TargetSummary }) {
  const badge = TARGET_STATUS_BADGE[s.status];
  const pct = Math.round(s.progress * 100);
  return (
    <ListRow
      href={to.target(s.target.id)}
      left={<TargetMark s={s.target} />}
      title={
        <Row justify="space-between" gap={8}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {s.target.name}
          </Text>
          <Badge label={badge.label} fg={badge.fg} bg={badge.bg} icon={badge.icon} />
        </Row>
      }
      subtitle={
        <Stack gap={6}>
          <Text variant="caption" color="textMuted" numeric>
            {`${formatINR(s.saved)} saved of ${formatINR(s.total)}`}
          </Text>
          <ProgressBar value={s.progress} height={6} label={`${s.target.name}: ${pct}% saved`} />
          <Text variant="caption" color="textMuted" numeric>
            {nextLine(s)}
          </Text>
        </Stack>
      }
    />
  );
}
