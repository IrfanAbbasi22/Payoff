# Sticky notes

Design, 13 December 2026. A short design: one table, a notes page, a note page that saves as you type, and pinned notes on the Dashboard.

## Why

The user wants something like Microsoft Sticky Notes inside Payoff: quick coloured notes they can jot down, find and delete. Our reading, not corrected: it's for short jottings next to the money ("HDFC bill on the 15th", "ask Dad about the ₹770"), not long documents. On Windows the notes stay in view on the desktop; in Payoff the nearest thing is the Dashboard, so pinned notes show there.

## Goals

- A **Sticky notes** page: a grid of coloured tiles, pinned first and then by last edit, with search and a **New note** button.
- A **note page** that fills the screen in the note's colour and saves as you type (no Save button). Formatting: bold, italic, bulleted and numbered lists, and strikethrough.
- Six note colours: yellow (the default), green, pink, purple, blue and grey, each with a dark-mode version.
- **Pin to Dashboard** and **Delete** (which asks first) on each note.
- A new note left blank is never saved.
- A **Pinned notes** card on the Dashboard once anything is pinned.
- Notes sync through Google Drive and are included in backups.

## Non-goals

- Pictures in notes. They would swell the Drive sync file.
- Reminders, alarms or due dates on notes.
- Sharing notes, or notes floating outside the app (a web app can't).
- Links between notes and loans, cards or other records.
- Merging two devices' edits to the same note. Sync keeps the newer version of the whole note.

## Anti-goals

- Note colours used anywhere except note backgrounds. They are not status colours, and the status colours (paid, partial, overdue) and gold are never used as note colours.
- A Save button, or a "you have unsaved changes" prompt.
- Empty notes cluttering the grid.
- Notes text that falls below 4.5:1 contrast on any note colour, in light or dark mode.

## Constraints

These are the same as for Credit cards:

- Static export. Ids go in the query string, and URLs are built with `to.*`.
- Writes go through a service via `mutate`. Pages never run SQL.
- Dates are `YYYY-MM-DD`, timestamps ISO.
- Sync works on whole rows (newest `updated_at` wins), and deletes leave tombstones.

## Approaches

1. **A page of its own only**, under More, like Credit cards. Simpler, but notes are out of sight.
2. **That page plus pinned notes on the Dashboard (chosen).** Pinned notes are as close as a web app gets to notes stuck on the desktop.

How the notes are stored and edited has one sensible way in this app. They go in a synced table of their own, like every other section. The text is stored in the existing Markdown subset (`src/utils/richText.ts`), extended with `~~strikethrough~~`. A separate rich-text format, or HTML, would break the plain-text CSV and sync story the other notes already follow.

## Design

### Data: migration v8 `sticky_notes`

```sql
CREATE TABLE sticky_notes (
  id         TEXT PRIMARY KEY,
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 20000),
  color      TEXT NOT NULL DEFAULT 'yellow'
             CHECK (color IN ('yellow', 'green', 'pink', 'purple', 'blue', 'grey')),
  pinned     INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

- `body` is the note in the richText Markdown subset. It is never empty: a blank note is not stored.
- Order: pinned first, then `updated_at` newest first. Changing colour or pin also moves `updated_at`, because sync needs it to.
- `SYNC_TABLES` and `BACKUP_TABLES` get `'sticky_notes'`. In backups it goes before `app_settings`. Older backups without the table still restore. The schema version becomes 8.

### Rich text: strikethrough

- `richText.ts` learns `~~text~~` the same way it knows `**bold**`: `Span` gains `strike`, the parser and serializer handle `~~`, and `\~` escapes it.
- `readNotesDom` reads `<s>`, `<strike>` and `<del>`, and `text-decoration: line-through`, as strikethrough.
- `notesToPlainText` drops the marks, as it does for bold.
- The strikethrough button is only in the sticky-note toolbar. The loan and card notes fields keep their four buttons, but they draw `~~` the same way if it ever appears.

### Service: `src/features/notes/services/notesService.ts`

Each function validates with zod and runs in one transaction.

- `createNote(ctx, { body, color })` returns the id. The body must be non-blank and at most 20,000 characters, and the colour one of the six.
- `updateNote(ctx, id, patch)`: the patch is `{ body?, color?, pinned? }` with the same rules. If nothing changes, it writes nothing and `updated_at` stays put.
- `deleteNote(ctx, id)`: the delete leaves a tombstone.
- `listNotes(ctx)` returns the notes in display order.
- Pure helpers in `utils/notes.ts`: sorting, a search match on the plain text (case-insensitive), and the preview lines for a tile.

### Store

- `useAppStore` gets a `notes: StickyNote[]` slice, and `refresh()` loads it.
- Typing saves often, so note saves must not re-run every loan's replay. `mutate` gets a way to refresh only the notes slice (still notifying sync). The builder chooses the shape.

### Screens and routes

| Route | Page |
| --- | --- |
| `notes` `/notes/` | **Sticky notes.** The grid. |
| `note(id?)` `/notes/note/?id=` | **A note.** With no id it starts a new note, which is created on the first character typed. Then the URL is replaced with `?id=`. |

**The Sticky notes page:**

- A search box and a **New note** button at the top. The search box only shows once there are notes.
- A grid of tiles, two across on a phone and more on wider screens. Each tile is the note's colour, shows the first few lines with formatting (clipped), a pin mark when pinned, and "Edited 13 Dec".
- Tapping a tile opens the note.
- The empty state invites the first note. When a search finds nothing, it says so.

**The note page:**

- It takes the whole screen in the note's colour, with no tab bar. The back button returns to where you came from.
- Header actions: **Pin** / **Unpin** and **Delete**. Delete asks "Delete this note?" with Delete and Cancel, then goes back.
- A row of six colour swatches, each a button with its colour's name for screen readers. The chosen one is marked with a tick, not by colour alone.
- The editor is the existing notes editor without its field label (it is named "Note" for screen readers). Its toolbar is bold, italic, strikethrough, bulleted list and numbered list. It starts focused on a new note.
- **Saving:** about 0.8 seconds after typing stops, on any colour or pin change, and on leaving the page (back, tab hidden, page closed). A quiet "Saved" or "Saving…" caption sits in the header area. There's no Save button.
- **Blank:** a new note is created only once it has text. An existing note that is blank when you leave it is deleted, with no prompt.
- **Sync while open:** the editor keeps what you're typing, so a synced copy arriving doesn't move the caret, and your next save wins. If the note was deleted on another device, the page says so and offers to go back.

**Everywhere else:**

- **Dashboard:** a **Pinned notes** card holds up to 6 tiles, the same as on the Sticky notes page, plus "N more on the Sticky notes page" when there are more. It appears in both the loans and no-loans layouts, after the Credit cards card, and only when a note is pinned.
- **More page and sidebar:** "Sticky notes" in `RECORDS` ("Quick notes in colour, pinned to your Dashboard"), with a new `note` icon.
- **Add page:** a **Sticky notes** section with "New note".
- **Navigation:** `/notes/note` is a full-screen page with no tab bar, like a form, and `/notes` keeps the More tab marked.
- **`docs/feature-requests.md`** gets a row for this feature.

### Colours

Six tints in `globals.css` as `--note-yellow` … `--note-grey`, with dark-mode versions under `[data-theme='dark']`. Each has a slightly stronger `-edge` shade for the tile border and the swatch ring. The text stays `--text` and must reach 4.5:1 on every tint. The pink leans magenta and the yellow leans lemon, so neither reads as overdue or as the partly-paid amber.

### Tests

- **Unit:**
  - richText strikethrough: parse, serialize, round trip, escapes, `readNotesDom` with `<s>`, `<strike>`, `<del>` and line-through.
  - Sorting, search and preview helpers.
  - Nav: `/notes` under More, and `/notes/note` with no tab bar.
- **Integration:**
  - create, update and delete
  - validation: blank body, over-long body, an unknown colour
  - an update that changes nothing leaves `updated_at` alone
  - a sync round trip with a tombstone
  - a backup round trip, and an old backup without the table
  - schema version 8

## Calls made while writing this (not discussed)

- **Strikethrough is in the sticky-note toolbar only.** Loan and card notes keep their toolbar.
- **Note text is capped at 20,000 characters**, so the sync file stays small.
- **An existing note emptied and left is deleted without asking**, as a new blank note is.
- **Saving** happens 0.8 seconds after typing stops.
- **The Dashboard shows up to 6 pinned notes.**
- **Colour or pin changes count as an edit** for "Edited 13 Dec" and the order.
- **The note page has no tab bar**, so the phone keyboard has the room.

## Left to the builder

The exact tints (within the contrast rule), the `note` icon path, the component split, how `mutate` refreshes one slice, the tile's line clamp, and the exact copy.
