'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

import { to } from '@/config/routes';
import { mutate, useAppStore } from '@/hooks/useAppStore';
import { useNav } from '@/hooks/useNav';
import { ServiceError } from '@/lib/serviceContext';
import type { NoteColor, NoteDraft } from '@/types/notes';
import { createNote, deleteNote, updateNote } from '../services/notesService';
import { SAVE_DELAY_MS, saveAction, serialRunner } from '../utils/notes';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'gone' | 'error';

const BLANK: NoteDraft = { title: '', body: '', color: 'yellow', pinned: false };

interface SaveJob {
  draft: NoteDraft;
  leaving: boolean;
}
type SaveRunner = ReturnType<typeof serialRunner<SaveJob>>;

/**
 * A sticky note being edited, saved as it is typed. The draft is read once
 * when the note opens: a synced copy arriving later never moves the caret, and
 * the next save wins. Saves run one at a time, so fast typing on a new note
 * creates it once. Leaving the page saves what's left, and a note left blank
 * is never kept.
 */
export function useNoteDraft(startId: string | null) {
  const nav = useNav();
  const [initial] = useState<NoteDraft | null>(() => {
    const n = startId ? useAppStore.getState().notes.find((x) => x.id === startId) : undefined;
    return n ? { title: n.title, body: n.body, color: n.color, pinned: n.pinned } : null;
  });
  const [draft, setDraft] = useState<NoteDraft>(initial ?? BLANK);
  const [id, setId] = useState<string | null>(initial ? startId : null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const idRef = useRef(id);
  const draftRef = useRef(draft);
  /** The draft as last stored, to skip saves that change nothing. */
  const savedRef = useRef<NoteDraft | null>(initial);
  /** Deleted here or elsewhere: nothing more is saved. */
  const goneRef = useRef(false);
  /** This page is deleting the note it left blank, so its disappearing is expected. */
  const droppingRef = useRef(false);
  const mountedRef = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** One save: work out what the draft needs (create, update, delete or nothing) and do it. */
  const run = useCallback(
    async ({ draft: d, leaving }: SaveJob) => {
      if (goneRef.current) return;
      const current = idRef.current;
      const action = saveAction(current, d, savedRef.current, leaving);
      const live = () => mountedRef.current;
      try {
        if (action === 'create') {
          const newId = await mutate((ctx) => createNote(ctx, d), { only: 'notes' });
          idRef.current = newId;
          savedRef.current = d;
          if (live()) {
            setId(newId);
            nav.replace(to.note(newId));
          }
        } else if (action === 'update') {
          await mutate((ctx) => updateNote(ctx, current!, d), { only: 'notes' });
          savedRef.current = d;
        } else if (action === 'delete') {
          droppingRef.current = true;
          try {
            await mutate((ctx) => deleteNote(ctx, current!), { only: 'notes' });
          } finally {
            droppingRef.current = false;
          }
          // If the page comes back (a restored tab) and words are typed, they make a new note.
          idRef.current = null;
          savedRef.current = null;
          if (live()) setId(null);
        }
        if (live()) {
          setStatus(savedRef.current ? 'saved' : 'idle');
          setError(null);
        }
      } catch (e) {
        if (e instanceof ServiceError && e.code === 'NOT_FOUND') {
          goneRef.current = true;
          if (live()) setStatus('gone');
          return;
        }
        if (live()) {
          setStatus('error');
          setError(e instanceof ServiceError ? e.message : 'This note could not be saved. Your words are still here.');
        }
      }
    },
    [nav],
  );

  /** Saves run one at a time; made on the first save, outside rendering. */
  const runnerRef = useRef<SaveRunner | null>(null);
  const runner = useCallback(() => (runnerRef.current ??= serialRunner(run)), [run]);

  const save = useCallback(
    (leaving: boolean) => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      if (goneRef.current) return Promise.resolve();
      return runner().push({ draft: draftRef.current, leaving });
    },
    [runner],
  );

  const change = useCallback((next: NoteDraft) => {
    draftRef.current = next;
    setDraft(next);
    if (!goneRef.current && saveAction(idRef.current, next, savedRef.current, false) !== 'none') setStatus('saving');
  }, []);

  /** Typing in the title or the text: save once typing stops. */
  const typed = useCallback(
    (next: NoteDraft) => {
      change(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(false), SAVE_DELAY_MS);
    },
    [change, save],
  );
  const setBody = useCallback((body: string) => typed({ ...draftRef.current, body }), [typed]);
  const setTitle = useCallback((title: string) => typed({ ...draftRef.current, title }), [typed]);

  const setColor = useCallback(
    (color: NoteColor) => {
      change({ ...draftRef.current, color });
      void save(false);
    },
    [change, save],
  );

  const togglePin = useCallback(() => {
    change({ ...draftRef.current, pinned: !draftRef.current.pinned });
    void save(false);
  }, [change, save]);

  /** Delete the note; anything still being saved finishes first, so a note just created goes too. */
  const remove = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    goneRef.current = true;
    await runner().idle();
    const current = idRef.current;
    if (!current) return;
    try {
      await mutate((ctx) => deleteNote(ctx, current), { only: 'notes' });
    } catch (e) {
      if (!(e instanceof ServiceError && e.code === 'NOT_FOUND')) throw e;
    }
  }, [runner]);

  // Save when the app goes to the background, and save (or drop a blank note) when the page goes.
  // Effect events, so this runs once per mount: its cleanup is a "leaving" save, which
  // must never run on a re-render.
  const saveNow = useEffectEvent((leaving: boolean) => void save(leaving));
  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveNow(false);
    };
    const onPageHide = () => saveNow(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      mountedRef.current = false;
      saveNow(true);
    };
  }, []);

  // Deleted on another device: the note is gone from the store after it had been saved.
  const exists = useAppStore((s) => (id ? s.notes.some((n) => n.id === id) : true));
  useEffect(() => {
    if (!exists && !goneRef.current && !droppingRef.current) {
      goneRef.current = true;
      setStatus('gone');
    }
  }, [exists]);

  return { id, draft, setTitle, setBody, setColor, togglePin, remove, status, error };
}
