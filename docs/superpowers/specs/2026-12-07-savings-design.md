# Savings: money kept in places, by person

Design, 7 December 2026. This is feature 1 in `docs/feature-requests.md`. The structure (a group per person, with the money tracked by place inside it) is the user's. The approach was chosen in conversation: option 1, places shared by everyone.

## Why

Dad gave the user money to keep safe: ₹5,000 cash in the locker and ₹15,000 in the wallet. The user wants to see where every rupee is and the total. They also hold money of their own, and possibly other people's, in the same physical places. So the app must answer two questions: how much am I holding for each person, and how much should each place physically contain?

## Goals

- **People:** a group per person (Irfan, Dady, anyone else). Each shows their total and the places their money sits in. That total is what the user is holding for them.
- **Places:** Locker, Wallet, Bank and so on, as **one shared list**. A place created for one person is available for everyone. Each place shows its total and how it splits between people ("Wallet ₹17,000: Dady ₹15,000, Irfan ₹2,000").
- **Entries:** three kinds of entry. Every balance is calculated from entries, never typed in.
  - **Add money:** a person, a place, a date, an amount and an optional note.
  - **Take out:** the same fields.
  - **Move:** from one person and place to another, in one step. It covers wallet to locker, and also "used ₹5,000 of Dady's money for my own expense" (Dady to Irfan).
- A history per person and per place, newest first.
- A grand total at the top of the Savings page and on a Dashboard card.
- Syncs through Google Drive and is included in backups.

## Non-goals

- Links to the cash book ("Cash save") or to money others owe the user (features 2 and 3). The `people` table is named generally so feature 2 and 3 can reuse it later.
- Interest, bank statements and reconciling against a bank.
- Sharing or exporting savings.
- Treating a person's money as a loan with a schedule. Dady's total is simply what's held for him.

## Anti-goals

- A typed-in balance, or a total that doesn't equal the sum of its entries.
- Taking out more than a person has in a place, which would be an input mistake.
- Status colours for amounts (they're reserved for EMI status), and "A · B" strings in labels.

## Constraints

These are the same as the cash book design (`2026-12-07-cashbook-design.md`):

- Static export. Ids go in the query string, and URLs are built with `to.*`.
- Writes go through services via `mutate`. Schema changes are a new migration: **version 5, `savings`**.
- Money is in paise, dates are `YYYY-MM-DD`, ids are UUIDs.
- Sync works on whole rows, the newest `updated_at` wins, hard deletes leave tombstones, and the merge drops orphaned children.

## Approaches

1. **People and places shared by everyone, with each entry tagged with a person and a place (chosen).** One list of places, so the app can show what a physical place holds across people. A person view and a place view both come from the same entries.
2. **Places nested inside each person.** Rejected: a physical wallet becomes two unrelated records, there's no per-place total, and moves between people get clumsy.
3. **Reuse the cash book.** Rejected: cycles and counts don't fit money that just sits somewhere.

## Design

### Data: migration v5 `savings`

```sql
CREATE TABLE people (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE places (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE money_entries (
  id           TEXT PRIMARY KEY,
  person_id    TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  place_id     TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('in','out')),
  entry_date   TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note         TEXT,
  move_id      TEXT,      -- the two halves of a move share it; NULL for add and take out
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_money_person ON money_entries(person_id, entry_date);
CREATE INDEX idx_money_place ON money_entries(place_id, entry_date);
CREATE INDEX idx_money_move ON money_entries(move_id) WHERE move_id IS NOT NULL;
```

A **move** is stored as two entries with the same `move_id`: an `out` from the source person and place, and an `in` to the target, with the same date, amount and note. Editing or deleting either half changes both.

### Calculations (pure): `src/features/savings/utils/savings.ts`

`summarizeSavings(people, places, entries) → SavingsSummary` returns:

- **`total`:** the sum of `in` minus the sum of `out`, over everything.
- **`byPerson`:** each person, in `created_at` order, with:
  - `total`
  - `places`: `{ place, balance }`, keeping only non-zero balances, sorted by the place's `created_at`
- **`byPlace`:** each place with:
  - `total`
  - `people`: `{ person, balance }`, keeping non-zero balances only
- **`balanceOf(personId, placeId)`:** used for validation.

Reference figures:

- Dady adds ₹5,000 to the Locker and ₹15,000 to the Wallet, and Irfan adds ₹2,000 to the Wallet. Then:
  - `total` is 2200000
  - Dady's total is 2000000
  - the Wallet's total is 1700000, split Dady 1500000 and Irfan 200000
- After a move of ₹3,000 from Dady's Wallet to Dady's Locker: Dady's Locker is 800000, Dady's Wallet is 1200000, and Dady's total is unchanged.

### Service: `src/features/savings/services/savingsService.ts`

Each function validates with zod, runs one transaction and stamps `updated_at`.

- **People and places:**
  - `createPerson(ctx, name)` and `createPlace(ctx, name)`. A name is 1–40 characters after trimming, and must be unique among people (or places), ignoring case (`VALIDATION`, "Already added").
  - `renamePerson` and `renamePlace`, with the same rules.
  - `deletePerson(ctx, id)`: hard delete with a tombstone. Their entries go by cascade, and the UI confirms first. Moves involving them lose both halves: when a person is deleted, the service also deletes the other half of any of their moves, so no half-move is left behind.
  - `deletePlace(ctx, id)`: only when no entry uses the place. Otherwise it fails with `PLACE_IN_USE`, "Move or take out the money first".
- **Entries:**
  - `addMoney(ctx, { personId, placeId, entryDate, amount, note })`
  - `takeOut(ctx, { personId, placeId, entryDate, amount, note })`: fails with `NOT_ENOUGH` ("Only ₹X of Dady's money is in the Wallet") when the amount is more than the current `balanceOf(person, place)`. The current balance counts every entry, whatever its date.
  - `move(ctx, { from: { personId, placeId }, to: { personId, placeId }, entryDate, amount, note })`: the same `NOT_ENOUGH` check on the source. If source and target are identical it fails with `VALIDATION`.
  - `updateEntry(ctx, id, fields)`:
    - for a plain entry, the fields are person, place, date, amount and note; the `NOT_ENOUGH` check excludes the entry being edited
    - for a move, the fields are from, to, date, amount and note, and both halves are updated
  - `deleteEntry(ctx, id)`: deletes the whole move if the entry is part of one, with tombstones.
- **Shared rules:** the amount is above 0 and at most `MAX_PAISE`; the date is valid and not after today (`FUTURE_DATE`); the note is at most 200 characters; an unknown person or place gives `NOT_FOUND`.
- `listSavings(ctx) → { people, places, entries, summary }`

### State, sync and backup

- `useAppStore.refresh()` also loads `savings` (`listSavings`).
- `SYNC_TABLES` gets `'people', 'places', 'money_entries'` appended. The merge drops `money_entries` whose person or place is gone, and also any move half whose partner is gone.
- `BACKUP_TABLES` gets the three tables, before `app_settings`.

### Screens and routes

| Route | Page |
| --- | --- |
| `savings` `/savings/` | Hero with the grand total, then **People** (each with their non-zero places), then **By place** (each place's total and per-person split). Buttons: Add money, Take out, Move. Empty state: "Add money" with a short explanation. |
| `person(id)` `/savings/person/?id=` | The person's total, their places, and their history (newest first). Header "Edit" renames or deletes them (confirmed). |
| `place(id)` `/savings/place/?id=` | The place's total, its per-person split, and its history. "Edit" renames it; delete only when unused. |
| `newMoney({ kind, personId?, placeId? })` `/savings/entry/new/?kind=in\|out\|move…` | The entry form, prefilled from the page it was opened on. |
| `money(id)` `/savings/entry/?id=` | Edit or delete an entry (both halves for a move). |

**Entry form:**

- **Type:** Add money, Take out or Move.
- **Whose money:** people as chips, plus "+ New person", which opens an inline name field.
- **Where:** places as chips, plus "+ New place".
- For a move, two groups of person and place: **From** and **To**. To defaults to the same person.
- **Amount**, **Date** (no later than today) and **Note** (optional).
- For Take out and Move, the hint under the amount says what's available, for example "Dady has ₹15,000 in the Wallet".
- New people and places typed in the form are created in the same save as the entry.

**History rows:**

- Add money: "Added", the place (on a person page) or the person (on a place page), the date, the note and the amount.
- Take out: "Taken out", with the same details.
- Move: "Moved", with "Wallet to Locker", "Dady to Irfan", or "Dady's Wallet to Irfan's Locker" when both change.

**Everywhere else:**

- Dashboard: a **Savings** card with the grand total and up to three people with their totals, linking to `/savings/`. It's shown with and without loans, after the cash book cards.
- Add page: a **Savings** section with Add money, Take out and Move.
- Shell:
  - `SECTIONS` gains `{ path: '/savings', tab: to.dashboard }`
  - `TOOLS` gains "Savings" with the `wallet` icon
  - `/savings/entry/new` counts as a form, so it hides the tab bar

### Tests

- **Unit (`summarizeSavings`):**
  - the reference figures above
  - zero-balance places are hidden from a person's list
  - a move between people changes both people's totals, but not the grand total
- **Integration:**
  - creating people and places, and rejecting duplicate names in any letter case
  - add, take out and `NOT_ENOUGH`
  - a move changes both halves; editing a move updates both halves; deleting one half deletes the move
  - `PLACE_IN_USE`
  - deleting a person removes their entries and the partner halves of their moves
  - validation: zero amount, a future date, an unknown person
  - a sync round trip, plus a merge cascade when a person is deleted on another device
  - backup round trip
  - an older backup without these tables restores
  - schema version 5

## Calls made while writing this (not discussed)

- Taking out or moving more than a person has in a place is blocked, using the current balance regardless of entry dates.
- A place can only be deleted once nothing uses it. Deleting a person removes their whole history, after confirmation.
- Names must be unique among people, and among places, ignoring case.
- People and places can be created on the fly from the entry form; there are no separate setup screens.
- Moves are stored as a linked pair of entries, and they're edited and deleted as one.
- The section is called **Savings**.
- An entry's type (add, take out, move) is fixed once saved. To change the type, delete the entry and add it again.
- Editing or deleting an earlier "Added" entry can leave a balance below zero. That isn't blocked; it shows with a minus sign, so the mistake is visible and can be fixed.
- The Dashboard card appears once there's at least one entry. Before that, the Add page and the sidebar lead into Savings.

## Left to the builder

Component split, exact copy within the style rules, icons, `ServiceErrorCode` names beyond `PLACE_IN_USE` and `NOT_ENOUGH`, and the store field shape beyond `savings`.
