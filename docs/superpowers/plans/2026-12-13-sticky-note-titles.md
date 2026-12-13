# Sticky notes: optional titles and links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give sticky notes an optional plain-text title (note page, tiles, search), and make web addresses in notes work as links.

**Architecture:**
- A v9 migration rebuilds `sticky_notes` with a `title` column and a "title or text" check, keeping existing notes.
- `NoteDraft` and `StickyNote` gain `title`. The blank rule moves from the body alone to the draft as a whole.
- The note page gains a title `input` above the formatting toolbar. Tiles render the title above the text.

**Tech Stack:** Next.js static export, React 19, zustand, zod 4, sql.js (node:sqlite in tests), Vitest, plain CSS.

**Spec:**
- `docs/superpowers/specs/2026-12-13-sticky-note-titles-design.md` (Tasks 1–3)
- `docs/superpowers/specs/2026-12-13-sticky-note-links-design.md` (Tasks 4–5)
- Both amend `docs/superpowers/specs/2026-12-13-sticky-notes-design.md`.

## Global Constraints

- Everything in the sticky-notes plan's Global Constraints still holds (`docs/superpowers/plans/2026-12-13-sticky-notes.md`).
- Title: plain text, trimmed when saved, at most **100** characters, optional, placeholder **"Title"**.
- Copy:
  - "Keep the title under 100 characters"
  - "Write something first", on the `body` field, when the title and text are both blank
- A note is blank only when the title is blank **and** the text has no words.
- The schema version becomes **9**. v8 rows keep their text and get `title = ''`.
- Links: only `http`, `https` and `www.` addresses. They open in a new tab with `rel="noopener noreferrer"` and are coloured `--primary`. Nothing about links is stored.
- Run `npm run check` at the end of every task, and `npm run build` too in Tasks 3 and 5.

## Review Focus

1. **A device already on v8 with notes:** after the update, every note is still there with the same text, colour, pin and dates. Task 1 pins this with a v8→v9 migration test.
2. **A title-only note whose text is cleared to empty:** it saves and stays. Clearing the title too, then leaving, deletes it. Task 2 pins this in `saveAction`, and Task 1 in `updateNote`.
3. **Pressing Enter in the title:** it moves to the text and never creates a line break or submits anything. Task 3 checks this in the browser.
4. **A title typed with leading or trailing spaces:** it is stored trimmed. The open note keeps what was typed, and its next save doesn't flap. Task 1 pins trimming, and Task 2 pins that `saveAction` compares drafts, not stored values.
5. **Search by a word that is only in the title:** it finds the note. Task 2 pins `matchesSearch`.
6. **Typing an address, then carrying on typing after it:** the caret never jumps, and the saved text is exactly what was typed. Task 5 checks this in the browser.
7. **An address followed by a full stop, comma or closing bracket:** the punctuation is not part of the link. Task 4 pins `findLinks`.

---

### Task 1: Title in the table, types, validation and service

**Files:**
- Modify:
  - `src/lib/db/migrations.ts` (add v9)
  - `src/types/notes.ts`
  - `src/lib/db/queries/notes.ts`
  - `src/features/notes/schemas/notesSchemas.ts`
  - `src/features/notes/services/notesService.ts`
  - `tests/fixtures/testDb.ts` (an `upTo` option)
- Test:
  - `tests/integration/notes.test.ts`
  - schema version 8 → 9 in `tests/integration/loans-payments.test.ts:62` and `tests/integration/sqljs-db.test.ts:14`

**Interfaces:**
- Produces:
  - `StickyNote.title: string` and `NoteDraft.title: string`.
  - `isBlankDraft(d: Pick<NoteDraft, 'title' | 'body'>): boolean` in `notesSchemas.ts`, replacing `isBlankNote(body)`. Keep `isBlankNote(body)` for the text alone.
  - `openTestDatabase(opts?: { upTo?: number })` migrates only up to `upTo`.
  - Service signatures are unchanged, with `title` now part of `NoteDraft` and `Partial<NoteDraft>`.

- [ ] **Step 1: Write the failing tests**

In `notes.test.ts`, the `note()` helper gets `title: ''`. Add these tests:

- **`title-only notes, and the blank rule covers both fields`:**
  - `createNote({ title: 'HDFC card', body: '' })` succeeds, and the list shows `{ title: 'HDFC card', body: '' }`.
  - `createNote({ title: '  ', body: '- ' })` fails with `fields.body === 'Write something first'`.
  - `createNote({ title: 'x'.repeat(101) })` fails with `fields.title === 'Keep the title under 100 characters'`.
  - `createNote({ title: 'x'.repeat(100) })` succeeds.
- **`titles are trimmed`:** `createNote({ title: '  HDFC card  ' })` stores `'HDFC card'`.
- **`clearing the text of a titled note is fine, clearing both is not`:**
  - Create `{ title: 'HDFC', body: 'Due 15th' }`.
  - `updateNote(id, { body: '' })` succeeds.
  - `updateNote(id, { title: '' })` then fails with `VALIDATION`, and the note keeps `title 'HDFC'`.
- **`a v8 database keeps its notes when it moves to v9`:**
  - `openTestDatabase({ upTo: 8 })`.
  - Insert a v8 row with raw SQL: `(id 'old', body 'Milk', color 'pink', pinned 1, created_at, updated_at)`.
  - `migrate(db)`.
  - `PRAGMA user_version` is 9, and `listNotes` gives `[{ id: 'old', title: '', body: 'Milk', color: 'pink', pinned: true, … }]` with unchanged timestamps.
- **The existing sync and backup round-trip tests:** give one note a title. They must still compare equal.

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest run tests/integration/notes.test.ts`
Expected: FAIL. `title` is missing from the type, the rows and the validation, and `upTo` is not supported.

- [ ] **Step 3: Implement**

- **Migration v9 `sticky_notes_titles`:** exactly the SQL in the titles design, including `CHECK (length(trim(title)) > 0 OR length(body) > 0)` and the copy, drop and rename.
- **The `upTo` fixture option:** pass `MIGRATIONS.filter((m) => m.version <= upTo)` to `migrate`. It only needs to apply to the node:sqlite path.
- **Repo:** maps `title` on list, insert and update.
- **Schemas:**
  - `noteTitle = z.string().trim().max(100, 'Keep the title under 100 characters')`.
  - Body: `z.string().max(NOTE_MAX, …)` with no blank refine.
  - `noteDraftSchema` gets an object-level `superRefine` that adds the "Write something first" issue at path `['body']` when `isBlankDraft`.
  - `notePatchSchema` is the field schemas `.partial()`, with no blank check.
- **Service:**
  - `createNote` parses with `noteDraftSchema`.
  - `updateNote` parses the patch, merges it over the stored note, then checks `isBlankDraft(merged)`. If blank, throw `validationError([{ path: ['body'], message: 'Write something first' }])`.
  - The no-op check also compares `title`.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx vitest run tests/integration`, then `npm run check`
Expected: PASS, version 9 included. Compiler errors in `src/features/notes` (hook, page, utils) where `NoteDraft` now needs `title` are fixed minimally in this task: add `title: ''` to `BLANK` and to the initial-draft mapping. The UI comes in Task 3.

- [ ] **Step 5: Commit** — `Sticky notes: optional title in the table, validation and service`

---

### Task 2: Helpers: blank drafts, save decisions, search

**Files:**
- Modify: `src/features/notes/utils/notes.ts`
- Test: `tests/unit/notes.test.ts`

**Interfaces:**
- Consumes: `isBlankDraft` (Task 1).
- Produces:
  - `saveAction` now treats a draft as blank via `isBlankDraft`, and compares `title` too.
  - `matchesSearch` checks `note.title` as well.
  - Re-export `isBlankDraft`.

- [ ] **Step 1: Write the failing tests**

The `d()` helper gets `title: ''`. Add:

```ts
expect(saveAction(null, d('', { title: 'HDFC card' }), null, false)).toBe('create');
expect(saveAction('n1', d('', { title: 'HDFC card' }), d('Due 15th', { title: 'HDFC card' }), false)).toBe('update');
expect(saveAction('n1', d('Milk', { title: 'Shop' }), d('Milk'), false)).toBe('update');      // a title change alone saves
expect(saveAction('n1', d('', { title: ' ' }), d('Milk'), true)).toBe('delete');               // blank title and text, leaving
expect(isBlankDraft({ title: ' ', body: '- ' })).toBe(true);
expect(isBlankDraft({ title: 'x', body: '' })).toBe(false);
expect(matchesSearch({ ...stored('Due 15th'), title: 'HDFC card' }, 'hdfc')).toBe(true);
```

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest run tests/unit/notes.test.ts`
Expected: FAIL on the title cases.

- [ ] **Step 3: Implement** in `utils/notes.ts`. Change no other behaviour.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx vitest run tests/unit/notes.test.ts`, then `npm run check`
Expected: PASS.

- [ ] **Step 5: Commit** — `Sticky notes: titles in save decisions and search`

---

### Task 3: Title on the note page and the tiles

**Files:**
- Modify:
  - `src/features/notes/hooks/useNoteDraft.ts` (`setTitle`)
  - `src/app/notes/note/page.tsx` (title input and focus)
  - `src/features/notes/components/NoteTile.tsx`
  - `src/app/globals.css`
- Test: `tests/unit/note-colors.test.ts` (title placeholder contrast)

**Interfaces:**
- Consumes: Tasks 1–2.
- Produces: `useNoteDraft(...)` returns `setTitle(title: string): void` too. It is debounced exactly like `setBody`.

- [ ] **Step 1: Write the failing contrast test**

In `note-colors.test.ts`, add `it('keep the title placeholder readable on every note in ${theme} mode')`. The colour token comes from `colourVar('.note-title-input::placeholder', 'color')`, and it must reach ≥ 4.5 on every `--note-*` tint.

- [ ] **Step 2: Run the test and check it fails**

Run: `npx vitest run tests/unit/note-colors.test.ts`
Expected: FAIL, because there's no rule yet and the token is undefined.

- [ ] **Step 3: Implement the UI**

- **Hook:** add `setTitle`. The initial draft includes `title` from the stored note.
- **Page:**
  - The title `<input className="note-title-input">` sits inside `.note-sheet`, between `.note-sheet-top` and the `RichEditor`.
  - Its props: `aria-label="Title"`, `placeholder="Title"`, `maxLength={100}`, `enterKeyHint="next"`, `autoCapitalize="sentences"`, `value={draft.title}` and `onChange` → `setTitle`.
  - On Enter: `preventDefault()`, then focus the editor through its `id` (give `RichEditor` `id={editorId}` from `useId()`) and collapse the selection to the end.
  - **Focus:** on a new note (`!startId`), focus the title one animation frame after mount, the same reason as Ruling 7 of the first plan. Drop `autoFocus` from `RichEditor`.
- **CSS `.note-title-input`:**
  - `width: 100%`, a transparent background, no border except `border-bottom: 1px solid var(--paper-edge)`.
  - `padding: var(--space-md) var(--space-lg)`, `font: inherit`, `font-size: 1.25rem`, `font-weight: 650`, `color: var(--text)`.
  - On `:focus`: `outline: none; border-bottom-color: var(--primary);`.
  - `.note-title-input::placeholder { color: var(--textMuted); opacity: 1; }`.
- **`NoteTile`:**
  - When `note.title.trim()` is set, render it first as `Text variant="bodyStrong"` with `numberOfLines={2}`.
  - Render `NotesText` only when the body isn't blank (`!isBlankNote(note.body)`).
  - The accessible name uses the title when there is one, otherwise the first line of text.

- [ ] **Step 4: Check it passes, builds and works in the browser**

Run: `npm run check`, then `npm run build`. Expected: PASS.

Then serve the build (`npm run preview -- --port 4173`), and with headless Edge over CDP check each of these:

1. A new note focuses the title.
2. Type "HDFC card" and press Enter: the focus moves to the text, and the title holds no line break.
3. A note with a title and no text is kept after leaving. Its tile shows "HDFC card" in bold.
4. Searching "hdfc" finds a note whose text lacks the word.
5. Clearing both fields and leaving deletes the note.

Also re-run the first plan's 30 checks, adapted so that new notes type into the text editor after focusing it explicitly. All pass. Look at the light and dark screenshots of a titled note and a titled tile.

- [ ] **Step 5: Commit** — `Sticky notes: title on the note page and the tiles`

---

### Task 4: Finding links, and links in read views

**Files:**
- Create: `src/utils/links.ts`
- Modify: `src/components/ui/notes.tsx` (`NotesText` links), `src/features/notes/components/NoteTile.tsx` (`links="look"`), `src/app/globals.css` (`.note-link`)
- Test: `tests/unit/links.test.ts`, `tests/unit/note-colors.test.ts`

**Interfaces:**
- Produces:
  - `findLinks(text: string): { start: number; end: number; href: string }[]`
  - `shortUrl(text: string): string`
  - `NotesText({ value, links = 'open' }: { value: string; links?: 'open' | 'look' })`

- [ ] **Step 1: Write the failing tests**

```ts
const texts = (s: string) => findLinks(s).map((l) => s.slice(l.start, l.end));
expect(findLinks('https://customer.savein.money/')).toEqual([{ start: 0, end: 30, href: 'https://customer.savein.money/' }]);
expect(findLinks('see www.hdfc.com.')).toEqual([{ start: 4, end: 16, href: 'https://www.hdfc.com' }]);
expect(texts('(https://x.com/a_(b))')).toEqual(['https://x.com/a_(b)']);
expect(texts('Pay at https://a.in, or https://b.in!')).toEqual(['https://a.in', 'https://b.in']);
expect(texts('HTTPS://X.COM/Path')).toEqual(['HTTPS://X.COM/Path']);
for (const none of ['https://', 'www.', 'javascript:alert(1)', 'ftp://x.com', 'Rs.500 file.pdf', 'https://nodot']) expect(findLinks(none), none).toEqual([]);
expect(texts('http://localhost:3000/notes')).toEqual(['http://localhost:3000/notes']);
expect(shortUrl('https://customer.savein.money/')).toBe('customer.savein.money');
expect(shortUrl('https://netbanking.hdfcbank.com/netbanking/login?x=1')).toBe('netbanking.hdfcbank.com/netbanki…');
```

In `note-colors.test.ts`, add `it('keep links readable on every note in ${theme} mode')`. The token comes from `colourVar('.note-link', 'color')` and must reach ≥ 4.5 on every `--note-*` tint.

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest run tests/unit/links.test.ts tests/unit/note-colors.test.ts`
Expected: FAIL. The module is missing, and there's no `.note-link` rule.

- [ ] **Step 3: Implement**

- **`links.ts`:**
  - Regex `/(?:https?:\/\/|www\.)[^\s<>"'\`]+/gi`.
  - Trim trailing `.,;:!?'"` and any unbalanced `)`, `]` or `}` in a loop.
  - Validate with `new URL(href)`: `http:` or `https:`, and a hostname with a dot or `localhost`.
- **`NotesText`:**
  - Split each span's text by `findLinks`.
  - `'open'` renders `<a className="note-link" href target="_blank" rel="noopener noreferrer">`.
  - `'look'` renders `<span className="note-link">{shortUrl(text)}</span>`.
  - Bold, italic and strike still wrap the pieces.
- **`NoteTile`:** passes `links="look"`.
- **CSS:** `.note-link, .rich a { color: var(--primary); text-decoration: underline; text-underline-offset: 2px; }`.

- [ ] **Step 4: Run the tests and check they pass**

Run: the same command, then `npm run check`
Expected: PASS.

- [ ] **Step 5: Commit** — `Notes: web addresses become links in read views`

---

### Task 5: Links while editing a sticky note

**Files:**
- Create: `src/components/ui/editorLinks.ts` (DOM helpers)
- Modify: `src/components/ui/notes.tsx` (`RichEditor links`, the Open link button), `src/components/ui/icons.tsx` (`open`), `src/app/notes/note/page.tsx` (passes `links`), `src/app/globals.css` (`.link-bubble`)

**Interfaces:**
- Consumes: `findLinks` and `shortUrl` (Task 4).
- Produces:
  - `linkify(root: HTMLElement, opts: { keepCaretRun: boolean }): void`. It unwraps stale anchors, normalizes, then wraps addresses.
  - `RichEditor` gains a `links?: boolean` prop.

- [ ] **Step 1: Write the failing browser checks**

Extend the CDP script with:
1. On a new note, type `Pay at https://customer.savein.money/`. Then:
   - With no space yet, the editor has no `a` element (the address is still being typed).
   - After typing a space and `today`, there's an `a[href="https://customer.savein.money/"]` and the caret is after `today` (the next typed character lands at the end).
   - The saved body is exactly `Pay at https://customer.savein.money/ today`.
2. Click inside the link (place the caret within it). A `.link-bubble[href="https://customer.savein.money/"]` shows, with text containing `customer.savein.money`. Moving the caret out of the link hides it.
3. Reopen the note: the link is drawn.
4. The tile shows `.note-link` with `customer.savein.money`, and a click on it opens the note.
5. A dues item with an address in its notes shows an `a.note-link` with `target="_blank"`.

Run them against the Task 4 build. Expected: FAIL on 1, 2 and 3.

- [ ] **Step 2: Implement**

- **`editorLinks.ts`:**
  - Wrap each match with `splitText` and `replaceWith`/`append` into `<a href>`.
  - Skip a match that the caret's text node is inside or at the end of when `keepCaretRun`.
  - Re-derive each anchor's `href` from its text.
  - Save the caret before unwrapping anchors, and restore it with `selection.collapse(node, offset)` afterwards. `splitText` and `normalize` keep live ranges.
- **`RichEditor`, when `links` is set:**
  - `fill` wraps links.
  - `onInput` runs `linkify(root, { keepCaretRun: true })` after the existing handling. `onBlur` runs it with `false`, before calling `onBlur`.
  - Ctrl/Cmd+click on an anchor calls `window.open(href, '_blank', 'noopener,noreferrer')`.
  - The existing `selectionchange` listener also tracks the anchor holding the caret, as `{ href, text, rect }`. When there is one, render a `position: fixed` `<a className="link-bubble" target="_blank" rel="noopener noreferrer">` with the `open` icon and `Open {shortUrl(text)}` just below the rectangle. Recompute it on scroll and resize, and use `onMouseDown={(e) => e.preventDefault()}`.
  - Hide the button on blur unless focus moves to the button itself.
- **The note page** passes `links` to `RichEditor`.
- **CSS `.link-bubble`:** a surface pill with a border and shadow, `--primary` text, caption size, and a z-index above the sheet.

- [ ] **Step 3: Check it passes**

Run: `npm run check`, `npm run build`, then the full CDP script: the Task 3 checks plus these 5. Expected: all PASS. Look at a screenshot of the Open link button in light and dark.

- [ ] **Step 4: Commit** — `Sticky notes: links while editing, with an Open link button`

---

### Task 6: Final verification

- [ ] **Step 1:** `npm run check` and `npm run build`. Both PASS.
- [ ] **Step 2:** Update `docs/feature-requests.md`: row 7 notes "with optional titles and links" and links all three design docs. Commit.
