import { format } from 'date-fns';

import type { ISODate } from '@/types/domain';
import type { NoteColor, NoteDraft, StickyNote } from '@/types/notes';
import { notesToPlainText } from '@/utils/richText';
import { isBlankDraft, isBlankNote } from '../schemas/notesSchemas';

export { isBlankDraft, isBlankNote };

export const NOTE_COLOR_LABELS: Record<NoteColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  pink: 'Pink',
  purple: 'Purple',
  blue: 'Blue',
  grey: 'Grey',
};

/** How long after the last keystroke a note saves itself. */
export const SAVE_DELAY_MS = 800;

/** Pinned notes shown on the Dashboard; the rest are a link away. */
export const DASHBOARD_PINNED = 6;

/** Whether a note's title or words (not its marks) contain the query, ignoring case. A blank query matches every note. */
export function matchesSearch(note: StickyNote, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || note.title.toLowerCase().includes(q) || notesToPlainText(note.body).toLowerCase().includes(q);
}

/** The local calendar day of a timestamp, for "Edited 13 Dec". */
export function editedOn(updatedAt: string): ISODate {
  return format(new Date(updatedAt), 'yyyy-MM-dd') as ISODate;
}

const sameDraft = (a: NoteDraft, b: NoteDraft) => a.title === b.title && a.body === b.body && a.color === b.color && a.pinned === b.pinned;

/**
 * What saving the note now should do. A blank note is never stored: a new one
 * waits for its first words, and a saved one emptied is deleted only once it
 * is left, so clearing it to start again doesn't lose it.
 */
export function saveAction(id: string | null, draft: NoteDraft, saved: NoteDraft | null, leaving: boolean): 'create' | 'update' | 'delete' | 'none' {
  const blank = isBlankDraft(draft);
  if (!id) return blank ? 'none' : 'create';
  if (blank) return leaving ? 'delete' : 'none';
  return saved && sameDraft(saved, draft) ? 'none' : 'update';
}

interface Waiter {
  resolve: () => void;
  reject: (e: unknown) => void;
}

/**
 * Run saves one at a time. With nothing running, a push starts at once; a push
 * while one runs replaces whatever was waiting, so only the latest value runs
 * next. Each push settles with the run that covered its value.
 */
export function serialRunner<T>(run: (value: T) => Promise<void>): { push(value: T): Promise<void>; idle(): Promise<void> } {
  let busy: Promise<void> | null = null;
  let waiting: { value: T; waiters: Waiter[] } | null = null;

  const start = (value: T, waiters: Waiter[]) => {
    let done: Promise<void>;
    try {
      done = run(value);
    } catch (e) {
      done = Promise.reject(e);
    }
    busy = done
      .then(
        () => waiters.forEach((w) => w.resolve()),
        (e: unknown) => waiters.forEach((w) => w.reject(e)),
      )
      .then(() => {
        busy = null;
        const next = waiting;
        waiting = null;
        if (next) start(next.value, next.waiters);
      });
  };

  return {
    push: (value) =>
      new Promise<void>((resolve, reject) => {
        const w = { resolve, reject };
        if (!busy) start(value, [w]);
        else if (waiting) {
          waiting.value = value;
          waiting.waiters.push(w);
        } else waiting = { value, waiters: [w] };
      }),
    idle: async () => {
      while (busy) await busy;
    },
  };
}
