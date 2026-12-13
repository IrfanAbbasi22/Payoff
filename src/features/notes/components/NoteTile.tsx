'use client';

import Link from 'next/link';

import { to } from '@/config/routes';
import type { StickyNote } from '@/types/notes';
import { formatDate } from '@/utils/format';
import { notesToPlainText } from '@/utils/richText';
import { Icon, NotesText, Text } from '@/components/ui';
import { editedOn, isBlankNote } from '../utils/notes';

/** The first line with words in it, without a list mark, to name the tile. */
function firstLine(body: string): string {
  const line = notesToPlainText(body)
    .split('\n')
    .find((l) => l.trim());
  return (line ?? '').replace(/^(- |\d+\. )/, '').trim();
}

/** A note as a coloured tile: its title and first lines, a pin when pinned, and when it was last edited. */
export function NoteTile({ note }: { note: StickyNote }) {
  const edited = `Edited ${formatDate(editedOn(note.updatedAt), 'd MMM')}`;
  const title = note.title.trim();
  return (
    <Link
      href={to.note(note.id)}
      className="note-tile note-paper"
      data-color={note.color}
      aria-label={`${title || firstLine(note.body)}${note.pinned ? ', pinned' : ''}. ${edited}`}
    >
      <div className="note-tile-body">
        {title ? (
          <Text variant="bodyStrong" numberOfLines={2} as="p">
            {title}
          </Text>
        ) : null}
        {isBlankNote(note.body) ? null : <NotesText value={note.body} links="look" />}
      </div>
      <div className="note-tile-foot">
        <Text variant="caption" color="textMuted">
          {edited}
        </Text>
        {note.pinned ? <Icon name="pin" size={16} color="textMuted" /> : null}
      </div>
    </Link>
  );
}
