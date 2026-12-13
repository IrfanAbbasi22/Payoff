'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { to } from '@/config/routes';
import { Page } from '@/components/layout/Page';
import { useAppStore } from '@/hooks/useAppStore';
import { useNav, useParam } from '@/hooks/useNav';
import { ColorSwatches } from '@/features/notes/components/ColorSwatches';
import { useNoteDraft } from '@/features/notes/hooks/useNoteDraft';
import { Alert, Button, Callout, EmptyState, Icon, RichEditor, Text } from '@/components/ui';

function NoteEditor({ startId }: { startId: string | null }) {
  const nav = useNav();
  const note = useNoteDraft(startId);
  const { draft, status } = note;
  const editorId = useId();
  const titleRef = useRef<HTMLInputElement>(null);

  // A new note starts in the title, a frame later so it lands after the page focuses its heading.
  useEffect(() => {
    if (startId) return;
    const frame = requestAnimationFrame(() => titleRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [startId]);

  // Enter in the title moves on to the text, with the caret at its end.
  const onTitleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const editor = document.getElementById(editorId);
    if (!editor) return;
    editor.focus();
    const sel = document.getSelection();
    if (sel) {
      sel.selectAllChildren(editor);
      sel.collapseToEnd();
    }
  };

  const confirmDelete = () =>
    Alert.alert('Delete this note?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void note.remove().then(() => nav.back(to.notes)) },
    ]);

  const actions = (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-pressed={draft.pinned}
        aria-label={draft.pinned ? 'Unpin from Dashboard' : 'Pin to Dashboard'}
        title={draft.pinned ? 'Unpin from Dashboard' : 'Pin to Dashboard'}
        onClick={note.togglePin}
        disabled={status === 'gone'}
      >
        <Icon name="pin" color={draft.pinned ? 'primary' : 'textMuted'} strokeWidth={draft.pinned ? 2.6 : 2} />
      </button>
      <button type="button" className="icon-btn" aria-label="Delete note" title="Delete note" onClick={confirmDelete} disabled={status === 'gone'}>
        <Icon name="trash" color="textMuted" />
      </button>
    </>
  );

  if (status === 'gone') {
    return (
      <Page title="Note" back={to.notes}>
        <Callout title="This note was deleted on another device.">
          <Button title="Back to notes" variant="ghost" size="sm" onClick={() => nav.back(to.notes)} />
        </Callout>
      </Page>
    );
  }

  return (
    <Page title="Note" back={to.notes} actions={actions}>
      <div className="note-sheet note-paper" data-color={draft.color}>
        <div className="note-sheet-top">
          <ColorSwatches value={draft.color} onChange={note.setColor} />
          {status === 'error' ? (
            <span role="alert">
              <Text variant="caption" color="danger">
                {note.error}
              </Text>
            </span>
          ) : status === 'saving' || status === 'saved' ? (
            <Text variant="caption" color="textMuted">
              {status === 'saving' ? 'Saving…' : 'Saved'}
            </Text>
          ) : null}
        </div>
        <input
          ref={titleRef}
          className="note-title-input"
          aria-label="Title"
          placeholder="Title"
          maxLength={100}
          enterKeyHint="next"
          autoCapitalize="sentences"
          autoComplete="off"
          value={draft.title}
          onChange={(e) => note.setTitle(e.target.value)}
          onKeyDown={onTitleKey}
        />
        <RichEditor id={editorId} value={draft.body} onChangeText={note.setBody} label="Note" strike links placeholder="Take a note…" />
      </div>
    </Page>
  );
}

export default function NoteScreen() {
  const param = useParam('id');
  // Read once: the URL gains ?id= when a new note is first saved, and the editor must stay as it is.
  const [startId] = useState(() => param ?? null);
  const [found] = useState(() => !startId || useAppStore.getState().notes.some((n) => n.id === startId));
  if (!found) {
    return (
      <Page title="Note" back={to.notes}>
        <EmptyState icon="alert-circle" title="Not found" body="It may have been deleted." />
      </Page>
    );
  }
  return <NoteEditor startId={startId} />;
}
