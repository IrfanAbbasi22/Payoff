# Sticky notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Sticky notes section: coloured notes that save as you type, with search, and pinned notes on the Dashboard.

**Architecture:** One synced table `sticky_notes` (migration v8), a feature folder `src/features/notes` (schemas, service, pure utils, an autosave hook and components), two routes (`/notes/`, `/notes/note/?id=`), and a Dashboard card. The note text uses the existing Markdown subset in `src/utils/richText.ts`, extended with `~~strikethrough~~`. The existing notes editor is split so the note page can use it without its field label.

**Tech Stack:** Next.js static export, React, zustand, zod, sql.js (node:sqlite in tests), Vitest, plain CSS.

**Spec:** `docs/superpowers/specs/2026-12-13-sticky-notes-design.md`

## Global Constraints

- Static export. Ids go in the query string, and every in-app URL comes from `to.*`. Before touching a route, read the relevant guide in `node_modules/next/dist/docs/`.
- Pages never run SQL. Every write is `mutate((ctx) => service(ctx, …))`.
- Imports across folders use `@/`. Files inside `src/features/notes` import each other relatively.
- Colours: `--note-*` tints are used only for note backgrounds, tile edges and swatches. Note colours never use gold or the status colours. Actions stay trust blue (`--primary`).
- Copy is in sentence case, with no "A · B" strings. Spell it "colour".
- Note body: never blank, at most **20,000** characters. Colours: `yellow` (the default), `green`, `pink`, `purple`, `blue`, `grey`.
- Autosave delay: **800 ms** after typing stops. The Dashboard shows at most **6** pinned notes.
- Run `npm run check` at the end of every task. Run `npm run build` too after Tasks 5 and 6, which touch routing.

## Review Focus

1. **Leaving within 0.8 s of typing** (back button, swiping the app away): the last characters must still be saved. Task 3 pins `saveAction(…, leaving: true)`, and Task 6 flushes on unmount and `pagehide`.
2. **Typing fast on a new note while its first save is in flight** must create one note, not two. Task 3 pins `serialRunner`.
3. **Existing loan and card notes that contain `~`** (for example "about ~₹500") must read and save exactly as before. Task 1 pins this.
4. **A search that matches formatted text:** "bill" finds `**bill**`, and searching "*" or "~~" doesn't match the marks themselves. Task 3 pins `matchesSearch`.
5. **A note deleted on another device while it's open here:** saving stops with no error message, and the page says it was deleted. Task 6 handles this in `useNoteDraft`. Task 2 pins `NOT_FOUND` on update.

---

### Task 1: Strikethrough in rich text

**Files:**
- Modify: `src/utils/richText.ts`
- Modify: `tests/unit/rich-text.test.ts`

**Interfaces:**
- Produces: `Span` becomes `{ text: string; bold: boolean; italic: boolean; strike: boolean }`. `parseNotes`, `serializeNotes`, `readNotesDom` and `notesToPlainText` keep their signatures. Task 4 relies on `strike` being on every span.

- [ ] **Step 1: Update the test helpers and write the failing tests**

In the test file, the `plain`, `bold` and `italic` helpers get `strike: false`. Add `const struck = (text: string): Span => ({ text, bold: false, italic: false, strike: true });`, and let `styled` also take `textDecoration`. Then add:

```ts
describe('strikethrough', () => {
  it('reads ~~ as strikethrough, inside words too', () => {
    expect(parseNotes('Pay ~~HDFC~~ ICICI')[0]!.spans).toEqual([plain('Pay '), struck('HDFC'), plain(' ICICI')]);
    expect(parseNotes('a~~b~~c')[0]!.spans).toEqual([plain('a'), struck('b'), plain('c')]);
  });
  it('combines with bold', () => {
    expect(parseNotes('**~~done~~**')[0]!.spans).toEqual([{ text: 'done', bold: true, italic: false, strike: true }]);
  });
  it('keeps a lone tilde as text, and writes it back unescaped', () => {
    expect(parseNotes('about ~₹500')[0]!.spans).toEqual([plain('about ~₹500')]);
    expect(serializeNotes([p(plain('about ~₹500'))])).toBe('about ~₹500');
  });
  it('round-trips tildes next to struck text', () => {
    for (const spans of [[plain('a~'), struck('b')], [struck('x'), plain('~y')], [plain('~~ literal ~~')]]) {
      expect(reread(serializeNotes([p(...spans)]))).toEqual([p(...spans)]);
    }
  });
  it('reads <s>, <strike>, <del> and line-through from the editor', () => {
    for (const node of [el('s', 'x'), el('strike', 'x'), el('del', 'x'), styled({ textDecoration: 'line-through' }, 'x')]) {
      expect(save(root(el('div', node)))).toBe('~~x~~');
    }
  });
  it('drops the marks in plain text', () => {
    expect(notesToPlainText('- ~~milk~~\n- eggs')).toBe('- milk\n- eggs');
  });
});
```

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest run tests/unit/rich-text.test.ts`
Expected: the new `strikethrough` tests FAIL. The old tests still pass once the helpers have `strike: false`, apart from any span-shape mismatches.

- [ ] **Step 3: Implement `~~` in `richText.ts`**

- `Mark` becomes `'**' | '_' | '~~'`. `~~` pairs like `**`: it may sit inside a word.
- `pushSpan` and `tidySpans` merge only spans that match on `strike` too.
- `inlineToMarkdown` opens and closes `~~` alongside the other marks.
- `readNotesDom` treats tags `S`, `STRIKE`, `DEL` and a `style.textDecoration` (or `textDecorationLine`) containing `line-through` as strike. A child inherits it.
- **Escaping:** a `~` that would otherwise be read as part of a `~~` mark is written `\~`. That covers two tildes together, and a tilde at a chunk edge next to an opening or closing `~~`. A lone `~` in plain text stays unescaped. Add `~` to `ESCAPABLE`.
- Update the file's header comment to list `~~struck~~`.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx vitest run tests/unit/rich-text.test.ts`
Expected: PASS, the old tests included.

- [ ] **Step 5: Commit**

```bash
git add src/utils/richText.ts tests/unit/rich-text.test.ts
git commit -m "Rich text: strikethrough"
```

---

### Task 2: Notes table, service, sync, backup and store slice

**Files:**
- Create: `src/types/notes.ts`, `src/lib/db/queries/notes.ts`, `src/features/notes/schemas/notesSchemas.ts`, `src/features/notes/services/notesService.ts`
- Modify: `src/lib/db/migrations.ts` (v8), `src/features/sync/utils/merge.ts` (`SYNC_TABLES`), `src/features/settings/services/backupService.ts` (`BACKUP_TABLES`, before `app_settings`), `src/hooks/useAppStore.ts`
- Test: `tests/integration/notes.test.ts`. In `tests/integration/loans-payments.test.ts:62` and `tests/integration/sqljs-db.test.ts:14`, change the schema version from 7 to 8.

**Interfaces:**
- Produces (`src/types/notes.ts`):
  ```ts
  export const NOTE_COLORS = ['yellow', 'green', 'pink', 'purple', 'blue', 'grey'] as const;
  export type NoteColor = (typeof NOTE_COLORS)[number];
  export interface StickyNote { id: string; body: string; color: NoteColor; pinned: boolean; createdAt: string; updatedAt: string }
  export interface NoteDraft { body: string; color: NoteColor; pinned: boolean }
  ```
- Produces (service):
  - `createNote(ctx, input: NoteDraft): Promise<string>`
  - `updateNote(ctx, id, patch: Partial<NoteDraft>): Promise<void>`
  - `deleteNote(ctx, id): Promise<void>`
  - `listNotes(ctx): Promise<StickyNote[]>`
- Produces (store): `notes: StickyNote[]` on `AppState`, loaded in `refresh()`.

- [ ] **Step 1: Write the failing integration tests**

Copy the scaffolding from `tests/integration/cards.test.ts` (`open`, `failure` and the clock, starting at `new Date(2026, 11, 13, 10, 0)`). Use `const note = (over: Partial<NoteDraft> = {}): NoteDraft => ({ body: 'HDFC bill on the **15th**', color: 'yellow', pinned: false, ...over })`.

- **`create and list in order`:** create A (yellow), then B (pinned, blue) at 10:05, then C at 10:10. `listNotes` returns `[B, C, A]`: pinned first, then newest `updatedAt`.
- **`validation`:** each of these fails with `VALIDATION`, and the field message is shown:
  - body `''` and `'  \n '`: `fields.body` is `'Write something first'`
  - a body of `'x'.repeat(20001)`: `'Keep it under 20,000 characters'`
  - a body of `'x'.repeat(20000)` succeeds
  - colour `'red' as NoteColor`: `fields.color` is `'Pick a colour'`
- **`update patches, and a no-op leaves updatedAt alone`:** at 10:30, `updateNote(id, { color: 'green' })` changes the colour and `updatedAt`. At 11:00, `updateNote(id, { color: 'green', body: sameBody })` leaves `updatedAt` at the 10:30 value.
- **`delete leaves a tombstone`:** a `sync_tombstones` row for `'sticky_notes'`. `updateNote` and `deleteNote` on `'missing'`, and `updateNote` on a deleted id, all fail with `NOT_FOUND`.
- **`sync round trip`:** same shape as the cards test. B gets an equal `listNotes`. After A deletes one note, the merged data has one fewer row.
- **`backup round trip, and old backups`:** same shape as the cards test, with `schemaVersion: 7` and `delete old.tables.sticky_notes`. The restore gives `[]`.

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest run tests/integration/notes.test.ts`
Expected: FAIL. The module `@/features/notes/services/notesService` is not found.

- [ ] **Step 3: Implement the data layer**

- **Migration v8 `sticky_notes`:** exactly the SQL in the spec.
- **`notesRepo`:** `list`, `get`, `insert`, `update`, `remove` (tombstone), mapping `pinned` 0/1 to a boolean. `list` orders by `pinned DESC, updated_at DESC, id ASC`.
- **Schemas:**
  - `noteBody`: blank means `notesToPlainText(body).trim() === ''`, with the copy above.
  - `noteColor`: `z.enum(NOTE_COLORS, …)`.
  - `noteDraftSchema`, and `.partial()` for patches.
- **Service:** zod, one transaction per call, `ServiceError('NOT_FOUND', 'Note not found')`. `updateNote` merges the patch over the stored note and writes only if `body`, `color` or `pinned` differ.
- **Tables:** add `'sticky_notes'` to the end of `SYNC_TABLES`, and to `BACKUP_TABLES` before `'app_settings'`.
- **Store:** add the `notes: StickyNote[]` slice, `[]` initially, set in `refresh()`.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx vitest run tests/integration` and `npm run check`
Expected: PASS, version 8 included.

- [ ] **Step 5: Commit**

```bash
git add src/types/notes.ts src/lib/db src/features/notes src/features/sync/utils/merge.ts src/features/settings/services/backupService.ts src/hooks/useAppStore.ts tests/integration
git commit -m "Sticky notes: table, service, sync and backup"
```

---

### Task 3: Pure helpers: search, save decisions, serial saves

**Files:**
- Create: `src/features/notes/utils/notes.ts`
- Test: `tests/unit/notes.test.ts`

**Interfaces:**
- Consumes: `NoteDraft`, `StickyNote` and `NOTE_COLORS` from Task 2, and `notesToPlainText` from Task 1.
- Produces:
  - `NOTE_COLOR_LABELS: Record<NoteColor, string>`: Yellow, Green, Pink, Purple, Blue, Grey.
  - `SAVE_DELAY_MS = 800` and `DASHBOARD_PINNED = 6`.
  - `isBlankNote(body: string): boolean`.
  - `matchesSearch(note: StickyNote, query: string): boolean`. Case-insensitive, on the plain text. A query that is blank after trimming matches everything.
  - `editedOn(updatedAt: string): ISODate`. The local calendar date of an ISO timestamp, to pass to `formatDate(…, 'd MMM')`.
  - `saveAction(id: string | null, draft: NoteDraft, saved: NoteDraft | null, leaving: boolean): 'create' | 'update' | 'delete' | 'none'`
  - `serialRunner<T>(run: (value: T) => Promise<void>): { push(value: T): Promise<void>; idle(): Promise<void> }`. At most one run is in flight. With none in flight, `push` starts a run synchronously. A push during a run replaces any value still waiting, so only the latest runs next. `push` resolves when the run that covers that value has finished, and rejects with that run's error. One failed run doesn't stop later pushes.

- [ ] **Step 1: Write the failing tests**

```ts
const d = (body: string, over: Partial<NoteDraft> = {}): NoteDraft => ({ body, color: 'yellow', pinned: false, ...over });

test('saveAction', () => {
  expect(saveAction(null, d(''), null, false)).toBe('none');
  expect(saveAction(null, d('- '), null, true)).toBe('none');          // an empty list item is blank
  expect(saveAction(null, d('Milk'), null, false)).toBe('create');
  expect(saveAction(null, d('Milk'), null, true)).toBe('create');       // leaving before the delay still saves
  expect(saveAction('n1', d('Milk'), d('Milk'), false)).toBe('none');
  expect(saveAction('n1', d('Milk', { pinned: true }), d('Milk'), false)).toBe('update');
  expect(saveAction('n1', d(''), d('Milk'), false)).toBe('none');       // emptied while open: kept for now
  expect(saveAction('n1', d(''), d('Milk'), true)).toBe('delete');      // emptied and left
});

test('matchesSearch reads through the marks', () => {
  const n = { body: 'Pay **HDFC bill**\n- ~~milk~~', color: 'yellow', pinned: false, id: 'a', createdAt: '', updatedAt: '' } as StickyNote;
  expect(matchesSearch(n, 'hdfc BILL')).toBe(true);
  expect(matchesSearch(n, 'milk')).toBe(true);
  expect(matchesSearch(n, '**')).toBe(false);
  expect(matchesSearch(n, '~~')).toBe(false);
  expect(matchesSearch(n, '   ')).toBe(true);
});

test('serialRunner: one create, then one update with the latest text', async () => {
  const runs: string[] = [];
  let release!: () => void;
  const r = serialRunner<string>(async (v) => {
    runs.push(v);
    if (runs.length === 1) await new Promise<void>((res) => (release = res));
  });
  const first = r.push('M');
  void r.push('Mi');
  const last = r.push('Milk');
  release();
  await Promise.all([first, last]);
  await r.idle();
  expect(runs).toEqual(['M', 'Milk']);
});

test('serialRunner keeps going after a failed run', async () => {
  let fail = true;
  const r = serialRunner<number>(async () => { if (fail) { fail = false; throw new Error('x'); } });
  await expect(r.push(1)).rejects.toThrow('x');
  await expect(r.push(2)).resolves.toBeUndefined();
});

test('editedOn is the local date', () => {
  expect(editedOn(new Date(2026, 11, 13, 23, 30).toISOString())).toBe('2026-12-13');
});
```

- [ ] **Step 2: Run the tests and check they fail**

Run: `npx vitest run tests/unit/notes.test.ts`
Expected: FAIL. The module is not found.

- [ ] **Step 3: Implement the helpers in `src/features/notes/utils/notes.ts`**

Compare drafts field by field in `saveAction`. Give `editedOn` the same `date-fns` `format(…, 'yyyy-MM-dd')` that `today()` uses.

- [ ] **Step 4: Run the tests and check they pass**

Run: `npx vitest run tests/unit/notes.test.ts`, then `npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/notes/utils tests/unit/notes.test.ts
git commit -m "Sticky notes: search, save decisions and serial saves"
```

---

### Task 4: Note colours, icons and a label-free editor

**Files:**
- Modify: `src/app/globals.css`, `src/components/ui/icons.tsx`, `src/components/ui/notes.tsx`, `src/components/ui/index.ts` (if exports need it)
- Test: `tests/unit/note-colors.test.ts`

**Interfaces:**
- Produces:
  - **CSS custom properties** `--note-{color}` and `--note-{color}-edge` for each `NoteColor`, in `:root` and `:root[data-theme='dark']`.
  - **Icons:** `note`, `pin` and `strikethrough`.
  - **`RichEditor`**, exported from `src/components/ui/notes.tsx`:
    ```ts
    export function RichEditor(props: {
      value: string; onChangeText: (v: string) => void; onBlur?: () => void;
      label: string;              // names the toolbar group, and the editor when labelledBy is absent
      labelledBy?: string; describedBy?: string; invalid?: boolean;
      placeholder?: string; strike?: boolean; autoFocus?: boolean; className?: string;
    }): JSX.Element               // the toolbar and the editable, with no field wrapper
    ```
  - `NotesField` is rebuilt on `RichEditor`, and its own output doesn't change.
  - `NotesText` draws strike spans as `<s>`.

- [ ] **Step 1: Write the failing contrast test**

`tests/unit/note-colors.test.ts` reads `src/app/globals.css` with `node:fs`. It pulls the `:root` and `[data-theme='dark']` blocks with a regex, and for each `NoteColor` asserts that `--text` and `--textMuted` reach a WCAG contrast of **≥ 4.5** on `--note-{color}`, in both themes. Write the relative-luminance formula inline in the test (about 10 lines). It also asserts that no `--note-*` value equals `--gold`, `--warningSoft`, `--dangerSoft` or `--successSoft` in the same theme.

- [ ] **Step 2: Run the test and check it fails**

Run: `npx vitest run tests/unit/note-colors.test.ts`
Expected: FAIL. No `--note-yellow` is found.

- [ ] **Step 3: Add the tokens and icons**

Start from these values. Adjust them only if the test says so:

| Colour | Light | Light edge | Dark | Dark edge |
| --- | --- | --- | --- | --- |
| yellow | `#fff6c2` | `#e8d36a` | `#3a3414` | `#8a7a2a` |
| green | `#dcf3dc` | `#8fcf94` | `#17321f` | `#3f8a52` |
| pink | `#fbe1f1` | `#e59ac8` | `#3b1a32` | `#9a4a82` |
| purple | `#e9e1fb` | `#b3a1ec` | `#2a2148` | `#6f5bb8` |
| blue | `#dbeafd` | `#8fb6ef` | `#162b4a` | `#4a78bf` |
| grey | `#e6eaf0` | `#aab4c3` | `#232b3a` | `#5d6a80` |

Icon paths are on the 24×24 grid. The builder may refine them:

- `note`: `'M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM20 14h-5a1 1 0 0 0-1 1v5'`
- `pin`: `'M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7'`
- `strikethrough`: `'M5 12h14M16 7a4 3 0 0 0-4-2c-2.2 0-4 1.2-4 3 0 1 .5 1.8 1.5 2.4M8 17a4 3 0 0 0 4 2c2.2 0 4-1.2 4-3 0-.6-.2-1.1-.5-1.5'`

- [ ] **Step 4: Split the editor**

- Move the toolbar and the editable out of `NotesField` into `RichEditor`. `NotesField` keeps its label, `.input-box.notes-box` and help text, and renders `RichEditor` inside.
- `Command` gains `'strikeThrough'`. The tool is `{ icon: 'strikethrough', label: 'Strikethrough' }` and shows only when `strike` is set. The order is bold, italic, strikethrough, a separator, then the two lists.
- `fill`/`append` wrap strike spans in `<s>`. Add `.rich s { text-decoration: line-through; }` to the CSS.
- `autoFocus` focuses the editor once on mount, with the caret at the end.

- [ ] **Step 5: Check it passes and nothing else changed**

Run: `npm run check`
Expected: PASS. Then `npm run dev`, open a loan's edit form, and check its Notes field: four buttons, and bold, italic and lists still work and save.

- [ ] **Step 6: Commit**

```bash
git add src/app/globals.css src/components/ui tests/unit/note-colors.test.ts
git commit -m "Notes editor: label-free RichEditor, strikethrough tool, note colours"
```

---

### Task 5: Routes, navigation, the Sticky notes page and the Dashboard card

**Files:**
- Modify: `src/config/routes.ts`, `src/components/layout/nav.ts`, `src/app/(tabs)/page.tsx`, `src/app/add/page.tsx`, `src/app/globals.css`, `docs/feature-requests.md`
- Create: `src/app/notes/page.tsx`, `src/features/notes/components/NoteTile.tsx`, `src/features/notes/components/PinnedNotes.tsx`
- Test: `tests/unit/nav.test.ts`

**Interfaces:**
- Consumes: `notes` from the store (Task 2), `matchesSearch`, `editedOn` and `DASHBOARD_PINNED` (Task 3), and `NotesText`, `RichEditor` and the `note`/`pin` icons (Task 4).
- Produces:
  - Routes `to.notes = '/notes/'` and `to.note(id?: string) => withQuery('/notes/note/', { id })`.
  - `NoteTile({ note }: { note: StickyNote })`.
  - `PinnedNotes({ notes }: { notes: StickyNote[] })`.

- [ ] **Step 1: Write the failing nav test**

In `tests/unit/nav.test.ts`, add `'/notes/note'` to the list in `is hidden on forms and unknown pages`. Add `expect(RECORDS.map((r) => r.label)).toContain('Sticky notes')` to a new `it('lists Sticky notes under More')`.

- [ ] **Step 2: Run the test and check it fails**

Run: `npx vitest run tests/unit/nav.test.ts`
Expected: FAIL on both.

- [ ] **Step 3: Add the route and nav**

- Add `RECORDS` entry `{ href: to.notes, label: 'Sticky notes', icon: 'note', about: 'Quick notes in colour, pinned to your Dashboard' }`.
- `isForm` also returns true for `'/notes/note'`. Update its comment: full-screen pages have no tab bar.

- [ ] **Step 4: Build `NoteTile`, the Sticky notes page and `PinnedNotes`**

- **`NoteTile`:**
  - A `next/link` to `to.note(id)` with class `note-tile` and `data-color={note.color}`.
  - The background is `var(--note-{color})`, with a 1px border in the `-edge` shade.
  - Inside: `NotesText`, clipped at about 6 lines (max-height and hidden overflow), a `pin` icon when pinned, and the caption `Edited {formatDate(editedOn(updatedAt), 'd MMM')}`.
  - The accessible name is the first line of plain text, then ", pinned" when pinned.
- **`/notes/` page:**
  - `Page title="Sticky notes" back={to.more}`.
  - A **New note** link button to `to.note()`.
  - Once there are notes, a `TextField` labelled "Search notes".
  - A `.note-grid` of tiles for the matching notes. Use CSS grid `repeat(auto-fill, minmax(150px, 1fr))`, which gives two columns on a 360px phone.
  - With no notes: `EmptyState` with icon `note`, title "Jot it down", body "Quick notes in colour. Pin the ones you need to your Dashboard." and the New note action.
  - When a search finds nothing: "No notes match "{query}"."
- **`PinnedNotes`:**
  - Renders nothing when no note is pinned.
  - Otherwise: `SectionHeader title="Pinned notes" action="All notes" href={to.notes}`, the first `DASHBOARD_PINNED` pinned notes as tiles, and when there are more, a link "{n} more on the Sticky notes page".
- **Dashboard:** `<PinnedNotes notes={notes} />` after the `CardsCard` line, in both layouts.
- **Add page:** a "Sticky notes" section with `Option icon="note" title="New note" body="A quick note in colour"` that goes to `to.note()`.
- **`docs/feature-requests.md`:** row 7, "Sticky notes", **Built** (design: `superpowers/specs/2026-12-13-sticky-notes-design.md`).

- [ ] **Step 5: Check it passes and looks right**

Run: `npm run check`, then `npm run build`
Expected: PASS, and `out/notes/index.html` and `out/notes/note/index.html` exist. In `npm run dev`, at 360px and at desktop width, in light and dark: the More page lists Sticky notes, the empty state shows, and the sidebar has the entry.

- [ ] **Step 6: Commit**

```bash
git add src/config/routes.ts src/components/layout/nav.ts "src/app/(tabs)/page.tsx" src/app/add/page.tsx src/app/notes/page.tsx src/features/notes/components src/app/globals.css docs/feature-requests.md tests/unit/nav.test.ts
git commit -m "Sticky notes: list page, navigation and pinned notes on the Dashboard"
```

---

### Task 6: The note page, with autosave

**Files:**
- Modify: `src/hooks/useAppStore.ts` (`mutate` options)
- Create: `src/features/notes/hooks/useNoteDraft.ts`, `src/app/notes/note/page.tsx`, `src/features/notes/components/ColorSwatches.tsx`
- Modify: `src/app/globals.css` (`.note-sheet`, `.note-swatches`)

**Interfaces:**
- Consumes: the service (Task 2), `saveAction`, `serialRunner`, `isBlankNote`, `SAVE_DELAY_MS` and `NOTE_COLOR_LABELS` (Task 3), `RichEditor` (Task 4), and `to.note` (Task 5).
- Produces:
  - `mutate<T>(fn, opts?: { only?: 'notes' }): Promise<T>`. With `only: 'notes'`, it re-reads only `notes` (through a new store action `refreshNotes()`) and still calls `notifyLocalChange()`.
  - `useNoteDraft(startId: string | null)` returns `{ id: string | null; draft: NoteDraft; setBody(md: string): void; setColor(c: NoteColor): void; togglePin(): void; remove(): Promise<void>; status: 'idle' | 'saving' | 'saved' | 'gone' | 'error'; error: string | null }`.

- [ ] **Step 1: Add the `mutate` option**

Add `refreshNotes()` to the store, and `opts.only` to `mutate`. Run `npm run check`. Expected: PASS, with no callers changed.

- [ ] **Step 2: Implement `useNoteDraft`**

- **Start:** the draft starts from the stored note when `startId` is set, otherwise from `{ body: '', color: 'yellow', pinned: false }`. Read it once; later store changes never overwrite the draft. `saved` starts as the stored draft, or `null`.
- **Running saves:** every save goes through one `serialRunner`.
  - A run calls `saveAction(idRef.current, draft, saved, leaving)`.
  - `create`: `createNote`. Set `idRef`. While still mounted, call `nav.replace(to.note(newId))`.
  - `update`: `updateNote(id, draft)`. `delete`: `deleteNote`.
  - Every write goes through `mutate(…, { only: 'notes' })`. On success, set `saved = draft` and `status = 'saved'`.
- **When saves happen:**
  - `setBody`: restart an 800 ms timer.
  - `setColor` and `togglePin`: save now.
  - `visibilitychange` to hidden: flush now.
  - `pagehide` and unmount: flush with `leaving = true`.
- **Deleted elsewhere:** if `id` is set and the store's `notes` no longer contain it after it was saved, set `status = 'gone'`. From then on every save is a no-op. A `NOT_FOUND` from the service also sets `'gone'`, not `'error'`.
- **`remove()`:** set `status = 'gone'` first, so the flush on leaving does nothing, then `deleteNote` if `id` is set.
- **Other errors:** `status = 'error'`, and `error` is the `ServiceError` message.

- [ ] **Step 3: Build the note page**

- **Keep the editor mounted:** read `useParam('id')` once into state (`useState(() => param ?? null)`). The `nav.replace` after the first save must not remount the editor or drop the caret. If a `startId` isn't in the store at mount, show `EmptyState icon="alert-circle" title="Not found" body="It may have been deleted."`.
- **The page:** `Page title="Note" back={to.notes}`. The actions are:
  - a pin `icon-btn` with `aria-pressed`, labelled "Pin to Dashboard" or "Unpin from Dashboard"
  - a `trash` `icon-btn` "Delete note", which runs `Alert.alert('Delete this note?', undefined, [Cancel, Delete (destructive) → remove() then nav.back(to.notes)])`
- **The sheet:** in `.note-sheet` (background `var(--note-{color})`, filling the main area's height):
  - `ColorSwatches`: six `button`s, each with `aria-label` from `NOTE_COLOR_LABELS` and `aria-pressed`. The chosen swatch shows a `checkmark` icon, and its ring uses the `-edge` shade.
  - A status caption: "Saving…" while a save is waiting or running, "Saved" after one, the error text on error, and nothing for a new blank note.
  - `RichEditor label="Note" strike autoFocus={!startId} placeholder="Take a note…"`.
- **Deleted elsewhere:** when `status === 'gone'` and nobody pressed Delete, swap the sheet for `Callout` "This note was deleted on another device." with a Back button.

- [ ] **Step 4: Check it works in the app**

Run: `npm run check`, then `npm run build`, then `npm run dev`. Check each of these:

1. New note, type "Milk", wait 1 s: "Saved", the URL has `?id=`, and the caret stays put.
2. Type, then press back straight away: the text is there on the list page.
3. New note, press back without typing: no tile appears.
4. Empty an existing note and leave: its tile is gone.
5. Pin it: it shows on the Dashboard. Unpin it: it's gone from there. A 7th pinned note shows "1 more…".
6. Switch through every colour, in light and dark.
7. Strikethrough survives a reload.
8. Delete asks first, then goes back.
9. Search finds a word inside bold text.
10. At a 360px width with the keyboard up (phone, or Chrome device mode), the editor stays usable.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useAppStore.ts src/features/notes src/app/notes/note src/app/globals.css
git commit -m "Sticky notes: note page that saves as you type"
```

---

### Task 7: Final verification

- [ ] **Step 1:** Run `npm run check` and `npm run build`. Expected: both PASS, and the build lists `/notes` and `/notes/note`.
- [ ] **Step 2:** Run `npm run preview` (the service worker is active). Load `/notes/`, go offline in DevTools, and create and edit a note. It saves and is still there after a reload.
- [ ] **Step 3:** Restore an older backup, from before v8, in Settings. It succeeds, and the notes list is empty or unchanged.
