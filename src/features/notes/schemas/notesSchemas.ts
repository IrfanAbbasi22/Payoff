import { z } from 'zod';

import { NOTE_COLORS, type NoteDraft } from '@/types/notes';
import { parseNotes } from '@/utils/richText';

export const NOTE_MAX = 20000;
export const TITLE_MAX = 100;

/** Text with no words in it (an empty list item counts as empty). */
export const isBlankNote = (body: string): boolean => parseNotes(body).every((line) => !line.spans.some((s) => s.text.trim()));

/** A note with neither a title nor any words: never stored. */
export const isBlankDraft = (d: Pick<NoteDraft, 'title' | 'body'>): boolean => !d.title.trim() && isBlankNote(d.body);

export const BLANK_MESSAGE = 'Write something first';

const fields = {
  title: z.string().trim().max(TITLE_MAX, 'Keep the title under 100 characters'),
  body: z.string().max(NOTE_MAX, 'Keep it under 20,000 characters'),
  color: z.enum(NOTE_COLORS, { error: 'Pick a colour' }),
  pinned: z.boolean(),
};

export const noteDraftSchema = z.object(fields).superRefine((d, ctx) => {
  if (isBlankDraft(d)) ctx.addIssue({ code: 'custom', path: ['body'], message: BLANK_MESSAGE });
});

/** Each field on its own; whether the merged note is blank is checked against the stored one. */
export const notePatchSchema = z.object(fields).partial();
