/**
 * Sticky notes: short notes in colour, written in the same Markdown subset as
 * every other note (see utils/richText). A note is never blank.
 */
export const NOTE_COLORS = ['yellow', 'green', 'pink', 'purple', 'blue', 'grey'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export interface StickyNote {
  id: string;
  /** The note in the richText Markdown subset. */
  body: string;
  color: NoteColor;
  /** Shown on the Dashboard. */
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

/** What the user edits: everything but the id and the timestamps. */
export interface NoteDraft {
  body: string;
  color: NoteColor;
  pinned: boolean;
}
