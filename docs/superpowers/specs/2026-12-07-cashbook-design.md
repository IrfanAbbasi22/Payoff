# Cash book for a business (Paradise Boutique)

Design, 7 December 2026. The approach was chosen in conversation (option 1, its own section). A server database (MongoDB) was considered and declined: stay on the current setup.

## Why

The user keeps the cash for their father's boutique, Paradise Boutique, by hand. The book is split into cycles: from one cash count to the next, several a month. In each cycle they write down the daily takings by date and the expenses with a label, then work out the available balance. Hand sums slip: cycle 1 was written as −₹507, but its figures add up to −₹493. The cash book makes Payoff do the sums, so the book is always right.

## Goals

- Create a business. Each business has a chain of cycles, and one cycle is open at a time.
- In the open cycle (or any earlier one), record **takings** (money in) and **expenses** (money out). Each entry has a date, an amount, a label (required for expenses) and an optional note.
- Show each cycle's opening balance, total in, total out and **available balance** (opening + in − out). These are always calculated, never typed in or stored.
- **Count cash** closes the open cycle at a date and time (default: now) and opens the next one.
- **Carry forward:** a new cycle's opening balance is the previous cycle's available balance, carried automatically. The user can override the opening balance of any cycle, and clear the override to go back to the carried figure. When an earlier cycle is corrected, later carried openings update.
- **Share summary:** copy or share a cycle as text in the layout of the user's own notes, for WhatsApp.
- Expense labels already used in the business are offered as quick picks.
- Syncs through Google Drive like loans, and is included in backups.

## Non-goals

- Linking entries to savings places, loans or the other planned features (see `docs/feature-requests.md`). "Cash save" and "CC bill" are plain labelled expenses for now.
- Comparing counted cash with expected cash, charts, reports and CSV export.
- Moving an entry to another cycle (delete it and add it again).
- A planned end date for a cycle.

## Anti-goals

- Any total that is typed in or stored instead of calculated.
- Entries lost or duplicated when the phone and the computer sync.
- Red or other status colours for a negative balance. Those colours are reserved for EMI status, so a shortfall shows as "−₹493" with the words "short by", not in red.

## Constraints (from AGENTS.md)

- Static export with no server. Pages are client components, record ids go in the query string, and every URL is built with `to.*` from `src/config/routes.ts`.
- Storage is SQLite via sql.js. Every write goes through a feature service, called via `mutate`. Schema changes are a new migration: **version 4, `cashbook`** (version 3 is `running_loans`).
- Money is integer paise, dates are `YYYY-MM-DD`, timestamps are ISO-8601, ids are UUIDs.
- Sync works on whole rows, and the newer `updated_at` wins. Hard deletes leave a tombstone. Children of a deleted row are dropped in the merge. A device with an older schema refuses newer data.
- Use the passbook-navy design kit (`src/components/ui`) and sentence-case labels, with no "A · B" strings.

## Approaches

1. **The cash book as its own section (chosen).** Businesses, cycles and entries get their own tables, service, pages and sync. It's quick to build and simple to use. Links to the savings feature come later.
2. **One shared money record now.** Places (locker, wallet, boutique cash) would be accounts, with every entry a transfer between them. Rejected for now: a bigger build, more abstract screens, and it would settle features 1–3 before they're discussed.
3. **A server database (MongoDB, own login).** Declined by the user: it needs a backend, takes away offline use, and means rewriting the data layer.

## Design

### Data: migration v4 `cashbook`

```sql
CREATE TABLE businesses (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE cash_cycles (
  id                     TEXT PRIMARY KEY,
  business_id            TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  opened_on              TEXT NOT NULL,   -- first day of the cycle (display and order)
  closed_at              TEXT,            -- ISO time the cash was counted; NULL = open
  opening_override_paise INTEGER,         -- NULL = carried from the previous cycle; may be negative
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
CREATE INDEX idx_cycles_business ON cash_cycles(business_id, opened_on);

CREATE TABLE cash_entries (
  id           TEXT PRIMARY KEY,
  cycle_id     TEXT NOT NULL REFERENCES cash_cycles(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('in','out')),
  entry_date   TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  label        TEXT,
  note         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  CHECK (kind = 'in' OR (label IS NOT NULL AND length(label) BETWEEN 1 AND 40))
);
CREATE INDEX idx_entries_cycle ON cash_entries(cycle_id, entry_date);
```

**Cycle order** within a business is by `opened_on`, then `created_at`, then `id`. An entry belongs to the cycle it was added to, not to a date range; dates are for display.

### Calculations (pure): `src/features/cashbook/utils/cashbook.ts`

- `summarizeCycles(cycles, entries) → CycleSummary[]`, in cycle order. For each cycle:
  - `opening` is the override if set, otherwise the previous cycle's `available` (0 for the first cycle)
  - `carried` is `override === null`
  - `totalIn` and `totalOut` are the sums of the entries
  - `available` is `opening + totalIn − totalOut`
- Reference figures from the user's notes:
  - Cycle 1, opening override 320300: in 879800, out 1249400, available **−49300**.
  - Cycle 2, carried: in 1737600, out 1131500 ("Previous ₹600" is no longer an entry), available **556800**.
  - Cycle 2 with an override of −60000: available **546100**, matching the note's implied ₹5,461.
- `summaryText(businessName, summary, entries)` builds the share text described below.

### Service: `src/features/cashbook/services/cashbookService.ts`

Each function validates with zod (`src/features/cashbook/schemas`), runs one transaction and stamps `updated_at`.

- `createBusiness(ctx, { name, openedOn, openingBalance })` creates the business and its first open cycle. A non-zero `openingBalance` is stored as that cycle's override.
- `renameBusiness(ctx, id, name)`
- `deleteBusiness(ctx, id)`: hard delete with a tombstone on the business. Cycles and entries go by cascade, and the merge drops them on other devices.
- `addEntry(ctx, { cycleId, kind, entryDate, amount, label, note })`, `updateEntry(ctx, id, …)` and `deleteEntry(ctx, id)` (tombstone). Rules:
  - the amount is above 0 and at most `MAX_PAISE`
  - the date is valid and not after today (`today(ctx)`)
  - expenses need a label of 1–40 characters after trimming; takings may have none
  - the note is at most 200 characters
  - entries may be added to or changed in closed cycles, and corrections flow forward
- `closeCycle(ctx, cycleId, countedAt)` works only on the business's latest cycle, which must be open. It sets `closed_at` and, in the same transaction, creates the next cycle with `opened_on` = the counted date + 1 day (local) and no override. This matches the notes: counted on 23 Nov, the next cycle starts 24 Nov.
- `reopenCycle(ctx, cycleId)` works only on the latest closed cycle, and only while the cycle after it is still empty (no entries, no override). It deletes that empty cycle (tombstone) and clears `closed_at`. Otherwise it fails with "Delete the entries in the newer cycle first".
- `updateCycle(ctx, cycleId, { openedOn, openingOverride })` sets or clears the override (`null` means carried) and changes the start date. `openedOn` must fall within the previous and next cycles' `opened_on`.
- `listCashbooks(ctx) → CashbookState[]` returns `{ business, cycles: CycleSummary[], entries }` per business, ordered by business `created_at`.

### State

`useAppStore.refresh()` also loads `cashbooks: CashbookState[]` through `listCashbooks`, so `mutate`, sync and restore refresh it with everything else. The data is small, so it is reloaded whole.

### Sync and backup

- `SYNC_TABLES` gets `'businesses', 'cash_cycles', 'cash_entries'` appended (foreign-key order), and `emptySyncData` covers them.
- The merge cascade is extended: cycles whose business is gone are dropped, then entries whose cycle is gone.
- `BACKUP_TABLES` gets the three tables. Restore already copes with missing columns and tables.
- If two devices tap "Count cash" at nearly the same time, a merge can leave two open cycles. The calculations don't care, because carry-forward follows cycle order. The UI treats the latest cycle as current and marks earlier open ones "Not counted". `closeCycle` on such an earlier cycle is allowed: it sets `closed_at` without creating a new cycle, because a newer one exists.

### Screens and navigation

New routes in `to.*`:

| Route | Page |
| --- | --- |
| `cashbook` `/cashbook/` | List of businesses with each one's available balance. Empty state: "Create a business". |
| `newBusiness` `/cashbook/new/` | Form: name, start date (default today), opening balance (optional; may be negative). |
| `business(id)` `/cashbook/business/?id=` | The current cycle view, then past cycles (date range, counted time, available). Header "Edit" renames or deletes the business. |
| `cycle(id)` `/cashbook/cycle/?id=` | The same view for any cycle. "Reopen" appears on the latest closed cycle when allowed. |
| `newEntry({ cycleId, kind })` `/cashbook/entry/new/?cycleId=&kind=in\|out` | Entry form. |
| `entry(id)` `/cashbook/entry/?id=` | Edit or delete an entry. |

The cycle view mirrors the user's notes:

```
Paradise Boutique
24 Nov – now                       [Share]
Available                       ₹5,568
Opening, carried       −₹493   [Change]
──────────────────────────────────────
Takings                        ₹17,376
  24 Nov                        ₹7,300
  25 Nov                        ₹4,550
  …
Expenses                       ₹11,315
  Food, 26 Nov                    ₹360
  Cab, 28 Nov                   ₹2,185
  …
[Add takings]  [Add expense]  [Count cash]
Past cycles ›
```

- "Change" on the opening edits the override with a signed amount and offers "Use carried balance". It labels the figure "Opening, set by you" or "Opening, carried".
- "Count cash" confirms with a date-and-time field (default now) and shows the closing balance before closing.
- The entry form has a Takings/Expense choice (prefilled from the link), amount, date (default today, no later than today), and a label for expenses with quick-pick chips from the business's 8 most-used labels. A note is optional. For takings the note stands in for the label ("UPI", "Cash").
- A negative available balance shows as "−₹493" with the caption "Short by ₹493", in normal text colours.
- `src/components/layout/Shell.tsx`:
  - `SECTIONS` gains `{ path: '/cashbook', tab: to.dashboard }`.
  - The `isForm` rule already covers `/cashbook/new` and `/cashbook/entry/new`.
  - `TOOLS` gains "Cash book".
- Dashboard: one card per business, showing the name, the available amount, "Cycle from 24 Nov", and "Add takings" / "Add expense" buttons. It appears both with and without loans (the empty-loans branch too).
- Add page: "Record takings" and "Record an expense" open the entry form for the only business's current cycle. With several businesses they open `/cashbook/` to pick one; with none, `/cashbook/new/`.

### Share text

`shareText(title, text)` is added to `src/lib/files.ts`. It uses `navigator.share({ title, text })` on touch devices when available and falls back to `navigator.clipboard.writeText`. It returns `'shared' | 'copied'`, and the page says "Copied" when it copied.

The format follows the user's notes:

- amounts in rupees with Indian grouping and no ₹ sign; paise only when non-zero
- the opening balance as the first takings line if positive, the first expenses line if negative, and omitted if zero; it counts in that section's total
- takings lines use the note if there is one, otherwise the date ("21 November")
- expense lines use the label, with the note in brackets if there is one
- an open cycle's heading reads "24 Nov 2026 – now"

```
Paradise Boutique
21 Nov – 23 Nov 2026, counted 23 Nov 10:00 PM

Takings
3,203 - Previous balance
3,975 - 21 November
2,000 - 21 November
2,400 - 22 November
423 - 23 November
= 12,001

Expenses
264 - Other
7,100 - CC bill
130 - Nihari
5,000 - Cash save
= 12,494

Available balance = -493
```

### Tests

- **Unit:**
  - `summarizeCycles` with the reference figures above, including clearing an override to go back to carried
  - `summaryText` producing exactly the block above for cycle 1, and the "– now" heading for an open cycle
- **Integration (in-memory SQLite and sql.js):**
  - creating a business opens a cycle
  - add, update and delete entries
  - `closeCycle` gives the next cycle opened on +1 day with a carried opening
  - editing a closed cycle's entry updates the next cycle's opening
  - an override persists through later edits
  - `reopenCycle` rules
  - validation: a zero or negative amount, a future date, and an expense without a label are rejected
  - sync: a round trip, plus the merge dropping cycles and entries of a business deleted on another device
  - backup includes the tables
  - the schema version is now 4

## Calls made while writing this (not discussed)

- The next cycle opens the day after the count. This matches the notes and can be changed per cycle.
- The count time is editable when closing, so a count recorded the next morning can still say "10 PM".
- Takings have no required label; the note is optional. Expenses must have a label.
- Entries can be edited in closed cycles; moving an entry between cycles isn't offered.
- The cash book gets no activity log.
- Opening balances accept a minus sign. A `parseSignedAmount` helper goes in `src/utils/parse.ts`, because `parseAmount` rejects negatives.

## Left to the builder

Icons from `src/components/ui/icons.tsx`, exact copy within the style rules, whether the opening and count prompts are dialogs or small pages, component split, `ServiceErrorCode` names, and the store field shape beyond what's named here.
