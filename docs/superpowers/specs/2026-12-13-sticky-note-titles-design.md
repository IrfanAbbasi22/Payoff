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
- Older backups and v8 sync files load with empty titles.

## Approaches

1. **Optional title (chosen by the user).** Quick jottings stay quick.
2. **Required title.** Rejected: every quick note would need two fields, and a new note couldn't save until it had a title.

## Design

### Data: migration v9 rebuilds `sticky_notes`

v8 has shipped: `origin/main` has it, and Pages deploys `main`. So notes may already exist on the user's devices. SQLite can't change a CHECK constraint in place, so v9 rebuilds the table and keeps every note, each with an empty title:

```sql
CREATE TABLE sticky_notes_v9 (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 100),
  body       TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 20000),
  color      ...,  -- as before
  pinned     ...,  -- as before
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (length(trim(title)) > 0 OR length(body) > 0)
);
INSERT INTO sticky_notes_v9 (id, title, body, color, pinned, created_at, updated_at)
  SELECT id, '', body, color, pinned, created_at, updated_at FROM sticky_notes;
DROP TABLE sticky_notes;
ALTER TABLE sticky_notes_v9 RENAME TO sticky_notes;
```

- **Older data:** sync and restore insert only the columns the database knows, so rows from a v8 device's sync file or a v8 backup arrive with `title = ''`.
- **Mixed versions:** a v9 device writes a v9 sync file, and a v8 device then asks to be updated before it syncs again. This is the existing schema-version rule.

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

- **A v9 migration rebuilds the table.** This replaces the first idea of amending v8, which was ruled out once the merge to `main` was found.
- **The title is plain text, capped at 100 characters, and trimmed when saved.**
- **The cursor starts in the title on a new note.**
- **The page header stays "Note".**
