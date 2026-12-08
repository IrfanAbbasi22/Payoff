# Credit cards: limit, outstanding and available

Design, 8 December 2026. A short design: one table, a list screen, a form and a Dashboard card.

## Why

The user has several credit cards (HDFC and others). They want one place that shows each card's limit, how much is outstanding, and how much is still available, with the totals across all cards on the Dashboard. Monthly bills and due dates come later.

## Goals

- A **Credit cards** screen to add, edit and delete cards. Each card has a name, a total limit, the current outstanding and optional notes.
- Each card shows its limit, outstanding, available amount and a bar for how much of the limit is used. It also shows when the outstanding was last updated ("Updated 8 Dec").
- Totals across all cards: total limit, outstanding and available.
- A Dashboard card with those three totals, shown once there's at least one card.
- Cards sync through Google Drive and are included in backups.

## Non-goals

- Monthly bills, due dates, minimum due, payments and calendar entries. The user chose to leave these for later.
- Interest, rewards and statement history.
- A history of outstanding figures. Only the current figure and its date are kept.
- Links to "Credit card EMI" loans in Loans or to "CC bill" expenses in the cash book. Each section stays separate.

## Anti-goals

- A negative available figure. Over the limit shows as "Over limit by ₹X".
- Status colours (paid, partial, overdue) on cards. Those are reserved for EMI status. The usage bar uses trust blue, like every other progress mark.
- Storing card numbers, even the last four digits.
- Adding card outstanding to the Dashboard hero ("left to pay on N loans"). A card EMI already tracked in Loans would be counted twice.

## Constraints

These are the same as for Savings and Dues:

- Static export. Ids go in the query string, and URLs are built with `to.*`.
- Writes go through services via `mutate`.
- Money is in paise, and dates are `YYYY-MM-DD`.
- Sync works on whole rows, and deletes leave tombstones.

## Approaches

1. **A table and section of its own (chosen).** It's built the same way as Savings and Dues.
2. **Cards as loans with the `credit_card` category.** Rejected: a loan needs a rate, tenure, EMI and schedule, and a card has none of these.
3. **Cards as Savings places with a negative balance.** Rejected: Savings is money held, not money owed, and the user keeps sections separate.

The user chose a separate screen with no calendar.

## Design

### Data: migration v7 `credit_cards`

```sql
CREATE TABLE credit_cards (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  limit_paise       INTEGER NOT NULL CHECK (limit_paise > 0),
  outstanding_paise INTEGER NOT NULL DEFAULT 0 CHECK (outstanding_paise >= 0),
  outstanding_on    TEXT NOT NULL,   -- the day the outstanding figure was last entered
  notes             TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
```

- Outstanding may be more than the limit, because banks do allow over-limit spending.
- Cards are listed in the order they were added (`created_at`).

### Calculations (pure): `src/features/cards/utils/cards.ts`

- `summarizeCard(card)` returns:
  - `available`: `max(0, limit − outstanding)`
  - `overLimit`: `max(0, outstanding − limit)`
  - `used`: `outstanding / limit`, capped at 1 for the bar
- `summarizeCards(cards)` returns `{ limit, outstanding, available, overLimit, items }`.
  - **Total available is the sum of each card's available amount**, not total limit minus total outstanding. A card over its limit doesn't reduce what's available on the other cards.

Reference figures:

| Card | Limit | Outstanding | Available | Over limit |
| --- | ---: | ---: | ---: | ---: |
| HDFC | ₹1,00,000 | ₹25,000 | ₹75,000 | 0 |
| ICICI | ₹50,000 | ₹52,000 | ₹0 | ₹2,000 |
| **Total** | **₹1,50,000** | **₹77,000** | **₹75,000** | **₹2,000** |

### Service: `src/features/cards/services/cardsService.ts`

Each function validates with zod and runs in one transaction.

- `createCard(ctx, { name, limit, outstanding, notes })`:
  - The name is trimmed and 1–40 characters long.
  - The name must be unique, ignoring case. A clash fails with `VALIDATION` "You already have a card called HDFC".
  - The limit must be above 0, and the outstanding 0 or more.
  - `outstanding_on` is set to today.
- `updateCard(ctx, id, input)`: the same rules. `outstanding_on` changes to today only if the outstanding amount changed.
- `deleteCard(ctx, id)`: the delete leaves a tombstone.
- `listCards(ctx)` returns `CardsState { cards, summary }`.

### Store, sync and backup

- `useAppStore` gets a `cards: CardsState` slice, and `refresh()` loads it.
- `SYNC_TABLES` and `BACKUP_TABLES` get `'credit_cards'`. In backups it goes before `app_settings`.
- Older backups without the table still restore. The schema version becomes 7.

### Screens and routes

| Route | Page |
| --- | --- |
| `cards` `/cards/` | **Credit cards.** See below. |
| `newCard` `/cards/new/` | The form. |
| `editCard(id)` `/cards/edit/?id=` | The same form, plus **Delete** (with a confirmation). |

**The Credit cards page:**

- At the top, a totals card: Total limit, Outstanding, Available, and an "Over limit" line when there is one.
- Below it, one row per card:
  - the name
  - "₹75,000 available of ₹1,00,000"
  - the usage bar
  - "₹25,000 outstanding, updated 8 Dec"
  - tapping the row opens the edit form
- An **Add a card** button, and an empty state when there are no cards.

**The form:**

- Fields: **Card name** (placeholder "HDFC Millennia"), **Total limit**, **Current outstanding** and **Notes**.
- A live line under the amounts: "₹75,000 available", or "Over limit by ₹2,000".

**Everywhere else:**

- **Dashboard:** a **Credit cards** card after the Dues card, in both the loans and no-loans layouts. Available is the large amount, with Total limit and Outstanding as rows below it. Tapping it opens `/cards/`.
- **Add page:** a **Credit cards** section with "Add a card" and "Update outstanding". "Update outstanding" opens the list; with exactly one card, it goes straight to that card's form.
- **Shell:**
  - `TOOLS` gains "Credit cards" with a new `card` icon added to `icons.tsx`.
  - `SECTIONS` gains `/cards`.
  - `/cards/new` and `/cards/edit` already count as forms.
- **`docs/feature-requests.md`** gets a row for this feature.

### Tests

- **Unit:** the reference figures, including over-limit and total available.
- **Integration:**
  - create, update and delete
  - validation: a limit of 0, a negative outstanding, a duplicate name
  - `outstanding_on` changes only when the outstanding amount changes
  - a sync round trip with a tombstone
  - a backup round trip, and an old backup without the table
  - schema version 7

## Calls made while writing this (not discussed)

- **Where it lives:** in the side menu and on the Add page, not as a bottom tab.
- **Outstanding is typed in by hand.** The "updated" date is set automatically when the amount changes.
- **Total available** is the sum of each card's available amount, so one over-limit card doesn't reduce the others.
- **Card names must be unique.**
- **No card numbers are stored.**
- **Tapping a card opens its edit form.** There's no separate detail page, because there's nothing else to show yet.
- **The Dashboard card's main figure is Available.**

## Left to the builder

Component split, exact copy, the `card` icon path, and error codes beyond `VALIDATION`.
