'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { TargetRow } from '@/features/targets/components/TargetRow';
import { PRESETS, trackLine, type PresetKey } from '@/features/targets/utils/targets';
import type { TargetSummary } from '@/types/targets';
import { formatINR } from '@/utils/format';
import { Amount, Card, Divider, EmptyState, Fab, ProgressBar, Row, SectionHeader, Stack, Text, space } from '@/components/ui';

function List({ items }: { items: TargetSummary[] }) {
  return (
    <Card list>
      {items.map((s, i) => (
        <div key={s.target.id}>
          {i > 0 ? <Divider /> : null}
          <TargetRow s={s} />
        </div>
      ))}
    </Card>
  );
}

function Presets() {
  return (
    <Stack gap={space.sm} style={{ alignSelf: 'stretch', maxWidth: 420, width: '100%', margin: '8px auto 0' }}>
      {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
        <Link key={key} href={to.newTarget({ preset: key })} className="btn btn-secondary" aria-describedby={`preset-${key}`}>
          {PRESETS[key].label}
        </Link>
      ))}
      <Link href={to.newTarget()} className="btn btn-primary">
        Make your own plan
      </Link>
      <ul className="sr-only">
        {(Object.keys(PRESETS) as PresetKey[]).map((key) => (
          <li key={key} id={`preset-${key}`}>
            {PRESETS[key].about}
          </li>
        ))}
      </ul>
    </Stack>
  );
}

export default function TargetsScreen() {
  const { items, totals } = useAppStore((s) => s.targets);

  if (items.length === 0) {
    return (
      <Page title="Savings targets" back={to.more}>
        <EmptyState
          icon="flag"
          title="Save with a plan"
          body="Pick a plan, like ₹50 more every week or ₹1 lakh in a year. Payoff lays out each deposit, keeps count as you pay, and tells you if you fall behind."
          action={<Presets />}
        />
      </Page>
    );
  }

  const open = items.filter((s) => s.status === 'active' || s.status === 'paused');
  const done = items.filter((s) => s.status === 'completed');
  const archived = items.filter((s) => s.status === 'archived');
  const pct = Math.round(totals.progress * 100);

  return (
    <Page title="Savings targets" back={to.more} fab={<Fab href={to.newTarget()} label="New savings target" text="New" />}>
      <section className="hero" aria-label="Saved across targets">
        <Stack gap={6}>
          <Text variant="label" color="onHeroMuted">
            Saved across targets
          </Text>
          <Amount paise={totals.saved} variant="hero" decimals="auto" as="p" />
          <Row justify="space-between" gap={space.md}>
            <Text variant="label" color="onHeroMuted" numeric>
              {`of ${formatINR(totals.total)}, ${pct}% done`}
            </Text>
            <Text variant="bodyStrong" color="onHero" numeric>
              {trackLine(totals.behind)}
            </Text>
          </Row>
          <ProgressBar value={totals.progress} color="var(--heroAccent)" track="var(--heroTrack)" label={`${pct}% of every target saved`} />
        </Stack>
      </section>
      {open.length > 0 ? (
        <>
          <SectionHeader title="Saving now" />
          <List items={open} />
        </>
      ) : null}
      {done.length > 0 ? (
        <>
          <SectionHeader title="Completed" />
          <List items={done} />
        </>
      ) : null}
      {archived.length > 0 ? (
        <>
          <SectionHeader title="Archived" />
          <List items={archived} />
        </>
      ) : null}
    </Page>
  );
}
