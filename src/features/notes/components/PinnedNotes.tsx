'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { StickyNote } from '@/types/notes';
import { SectionHeader } from '@/components/ui';
import { DASHBOARD_PINNED } from '../utils/notes';
import { NoteTile } from './NoteTile';

/** Pinned notes on the Dashboard, the nearest thing to notes stuck on a desktop. Nothing when none is pinned. */
export function PinnedNotes({ notes }: { notes: StickyNote[] }) {
  const pinned = notes.filter((n) => n.pinned);
  if (pinned.length === 0) return null;
  const more = pinned.length - DASHBOARD_PINNED;
  return (
    <section className="stack" style={{ gap: 'var(--space-md)' }} aria-label="Pinned notes">
      <SectionHeader title="Pinned notes" action="All notes" href={to.notes} />
      <div className="note-grid">
        {pinned.slice(0, DASHBOARD_PINNED).map((n) => (
          <NoteTile key={n.id} note={n} />
        ))}
      </div>
      {more > 0 ? (
        <Link href={to.notes} className="t t-label" style={{ color: 'var(--primary)' }}>
          {`${more} more on the Sticky notes page`}
        </Link>
      ) : null}
    </section>
  );
}
