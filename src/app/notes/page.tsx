'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { NoteTile } from '@/features/notes/components/NoteTile';
import { matchesSearch } from '@/features/notes/utils/notes';
import { EmptyState, Text, TextField } from '@/components/ui';

function NewNote({ centered }: { centered?: boolean }) {
  return (
    <Link href={to.note()} className="btn btn-primary btn-sm" style={{ alignSelf: centered ? 'center' : 'flex-start' }}>
      New note
    </Link>
  );
}

export default function NotesScreen() {
  const notes = useAppStore((s) => s.notes);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => notes.filter((n) => matchesSearch(n, query)), [notes, query]);

  if (notes.length === 0) {
    return (
      <Page title="Sticky notes" back={to.more}>
        <EmptyState icon="note" title="Jot it down" body="Quick notes in colour. Pin the ones you need to your Dashboard." action={<NewNote centered />} />
      </Page>
    );
  }

  return (
    <Page title="Sticky notes" back={to.more}>
      <NewNote />
      <TextField label="Search notes" value={query} onChangeText={setQuery} type="search" />
      {shown.length === 0 ? (
        <Text color="textMuted" as="p">
          {`No notes match “${query.trim()}”.`}
        </Text>
      ) : (
        <div className="note-grid">
          {shown.map((n) => (
            <NoteTile key={n.id} note={n} />
          ))}
        </div>
      )}
    </Page>
  );
}
