import { z } from 'zod';

import { NOTE_COLORS } from '@/types/notes';
import { parseNotes } from '@/utils/richText';

export const NOTE_MAX = 20000;

/** A note with no words in it (an empty list item counts as empty). */
export const isBlankNote = (body: string): boolean => parseNotes(body).every((line) => !line.spans.some((s) => s.text.trim()));

const noteBody = z
  .string()
  .max(NOTE_MAX, 'Keep it under 20,000 characters')
  .refine((s) => !isBlankNote(s), 'Write something first');

export const noteDraftSchema = z.object({
  body: noteBody,
  color: z.enum(NOTE_COLORS, { error: 'Pick a colour' }),
  pinned: z.boolean(),
});

export const notePatchSchema = noteDraftSchema.partial();
