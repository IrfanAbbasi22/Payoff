# Sticky notes: optional titles

Design, 13 December 2026. A short design that amends `2026-12-13-sticky-notes-design.md`.

## Why

The user asked for a title on notes. Our reading, not corrected: it's so a note can be recognised at a glance, with "HDFC card" on top and the details below. The user chose an **optional** title.

## Goals

- A note can be a title, text, or both.
- The note page has a title line above the formatting buttons:
  - plain text, in larger bold type
  - up to 100 characters
  - placeholder "Title"
- On a new note the cursor starts in the title. Enter moves it to the text.
- The title saves with the text, 0.8 s after typing stops and on leaving.
- A note counts as blank, and is never kept, only when both the title and the text are empty.
- **Tiles** (Sticky notes page and Dashboard):
  - The title shows in bold, then the first lines of text.
  - With no title, a tile looks as it does today.
  - The accessible name is the title, or the first line of text when there's no title.
- Search matches the title as well as the text.

## Non-goals

- Formatting in titles.
- Requiring a title.
- Showing the title in the page header, which stays "Note".

## Constraints

- Everything in the sticky notes design still holds.
- Sync and backups carry the new column automatically.
- Older backups restore with empty titles.

## Approaches

1. **Optional title (chosen by the user).** Quick jottings stay quick.
2. **Required title.** Rejected: every quick note would need two fields, and a new note couldn't save until it had a title.

## Design

### Data: amend migration v8 rather than add v9

The `sticky_notes` table exists only on the unmerged `sticky-notes` branch and has never shipped, so v8 is changed in place:

```sql
CREATE TABLE sticky_notes (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 100),
  body       TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 20000),
  color      ...,  -- as before
  pinned     ...,  -- as before
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (length(trim(title)) > 0 OR length(body) > 0)
);
```

### Types, validation and service

- **Types:** `StickyNote` and `NoteDraft` gain `title: string`.
- **Validation:**
  - The title is trimmed and at most 100 characters. Too long gives "Keep the title under 100 characters".
  - A note whose title is blank and whose text has no words fails with "Write something first", on the `body` field.
- **Updates:** a patch is checked field by field, then the blank rule is checked on the merged note. So clearing the text of a titled note is fine, and clearing both fails.

### Note page

- **The title field:**
  - A borderless `input` at the top of the sheet, named "Title".
  - `maxLength` 100 and `enterKeyHint="next"`.
  - A bottom rule in the note's edge shade that turns trust blue on focus, so focus is visible.
  - Its placeholder uses `--textMuted`, which reaches 4.5:1 on every tint.
- **Focus:**
  - On a new note, the title is focused one frame after mount.
  - Enter in the title focuses the text, with the caret at the end.
  - The text editor no longer autofocuses.

### Tiles and search

- **Tiles:** the title is set at `bodyStrong` weight and up to two lines, above the clipped text. A note with a title and no text shows the title alone.
- **Search:** `matchesSearch` checks the title plus the plain text.

### Tests

- **Integration:**
  - a title-only note is created
  - both blank fails
  - a title over 100 characters fails
  - the title is trimmed
  - clearing the text of a titled note works, and clearing both fails
  - sync and backup round trips with titles
- **Unit:**
  - `isBlankDraft`
  - `saveAction` with title-only drafts and with title changes
  - `matchesSearch` on the title
  - the title placeholder's contrast
- **Browser (CDP):**
  - a new note focuses the title
  - Enter moves to the text
  - a title-only note is kept and its tile shows the title
  - search finds a note by its title

## Calls made (not discussed)

- **v8 is amended in place, not followed by a v9.** If the branch was already opened in a browser, that copy's site data must be cleared.
- **The title is plain text, capped at 100 characters, and trimmed when saved.**
- **The cursor starts in the title on a new note.**
- **The page header stays "Note".**
