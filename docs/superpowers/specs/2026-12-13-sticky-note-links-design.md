# Sticky notes: links in the text

Design, 13 December 2026. A short design that amends `2026-12-13-sticky-notes-design.md`, alongside `2026-12-13-sticky-note-titles-design.md`.

## Why

The user typed `https://customer.savein.money/` into a note and asked for URL support. Our reading, not corrected: it's for keeping handy links, such as bank portals and payment pages, in a note and opening them in one tap. The user chose **links in the text**, as in Microsoft Sticky Notes, over link chips under the note.

## Goals

- **On the note page:**
  - Web addresses turn into blue, underlined links as you type or paste.
  - Tapping or clicking a link puts the caret there, as for any text, and shows a small **Open link** button next to it.
  - Ctrl/Cmd+click opens the link straight away.
- **On tiles** (Sticky notes page and Dashboard): addresses are drawn as links, shortened when long, but a tap still opens the note. A tile is a single link, and links can't nest.
- **Read views of other notes:** the notes on the dues, payment and prepayment pages turn addresses into links you can tap.
- **Opening:** links open in a new browser tab, with `rel="noopener noreferrer"`.

## Non-goals

- Link text that differs from the address (`[text](url)`), or a "link" toolbar button.
- Bare domains with no `www.` or scheme, such as `savein.money`: too many false matches, like `Rs.500` or `file.pdf`.
- Link previews, phone numbers and email addresses.
- Links inside the loan and card notes editor (`NotesField`). Only read views get them there.

## Anti-goals

- A tap that opens a site when the user meant to place the caret.
- Any scheme except `http` and `https` becoming a link, `javascript:` included.
- Changing what is stored: links are found when a note is drawn, and the text is saved exactly as typed.

## Constraints

- Notes are stored in the richText Markdown subset. That stays as it is: no link syntax is added, and sync, backup and the schema don't change.
- Trust blue (`--primary`) is the colour for links, as for every action. It must reach 4.5:1 on every note tint in both themes.
- No new dependencies. Detection uses a regular expression plus the platform `URL` parser.

## Approaches

1. **Links in the text, with an Open link button (chosen).** It looks like Microsoft's app, and the button keeps editing possible on phones.
2. **Link chips under the note, as in Google Keep.** Simpler and very robust, but the address in the text doesn't look like a link. Rejected by the user.

## Design

### Finding links: `src/utils/links.ts` (pure)

**`findLinks(text): { start: number; end: number; href: string }[]`**
- Matches `https://…`, `http://…` and `www.…`, ignoring case, up to whitespace or `<>"'\``.
- Then trims trailing `. , ; : ! ? ' "` and any unbalanced `)`, `]` or `}`.
- `www.` addresses get `https://` in their `href`.
- A match is kept only when `new URL(href)` parses, its protocol is `http:` or `https:`, and its hostname contains a dot or is `localhost`.

**`shortUrl(text): string`**
- Drops the scheme and a trailing `/`.
- Cuts to 32 characters with `…`.

### Read views: `NotesText`

- `NotesText` gains `links?: 'open' | 'look'`, default `'open'`.
- It splits each span's text with `findLinks`.
- **`'open'`** renders `<a class="note-link" href target="_blank" rel="noopener noreferrer">`.
- **`'look'`** renders `<span class="note-link">` with `shortUrl` text. Tiles use this one.
- `NotesBlock` passes `'open'`.

### Editor: `RichEditor links`

A new `links` prop, used only by the sticky note page.

**Drawing:** `fill` wraps the addresses it finds in `<a href>` elements. Stored text is unchanged, because `readNotesDom` reads `<a>` as inline text.

**Linking while typing.** After each input, and fully on blur:
- An anchor whose text is no longer exactly one address is unwrapped, and its parent normalized.
- An `<a>` is kept in step with its text: `href` is re-derived.
- Addresses in plain text nodes are wrapped, except one the caret is inside or at the end of, which is still being typed.
- The caret is kept through every DOM change.

**Opening:**
- When the caret is inside a link, a small floating **Open link** button appears just below it, labelled with `shortUrl`.
- It is a real `<a target="_blank" rel="noopener noreferrer">`, placed with `position: fixed` from the link's rectangle and moved on scroll and resize.
- It stays reachable by Tab, and `mousedown` doesn't take focus from the editor.
- Ctrl/Cmd+click on a link in the editor opens it.

**Styling:**
- `.note-link` (and `.rich a`) uses `color: var(--primary)` with an underline.
- A new `open` icon goes on the button.

### Tests

- **Unit:**
  - `findLinks`: the user's address, `www.` with a trailing full stop, balanced brackets, `https://` alone, `javascript:`, `ftp:`, `Rs.500 file.pdf`, two links on one line, a trailing comma or `!`, and uppercase schemes.
  - `shortUrl`.
  - Link colour contrast on every tint.
- **Browser (CDP):**
  - Typing an address then a space makes a link.
  - The caret stays after the space, and the saved text is unchanged.
  - Tapping inside the link shows Open link with the right `href`.
  - Reopening the note draws the link.
  - A tile shows the link look, and tapping it opens the note.
  - The dues notes read view has a working link.

## Calls made (not discussed)

- **Only `http`, `https` and `www.` addresses become links.** Bare domains don't.
- **The loan and card notes editor doesn't link while typing.** Their read views do.
- **Tiles shorten long addresses to 32 characters.**
- **Editor links are worked out from the text,** so nothing new is stored or synced.
