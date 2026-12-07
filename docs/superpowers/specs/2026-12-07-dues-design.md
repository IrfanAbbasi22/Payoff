# Dues: money owed to you, and money you owe

Design, 7 December 2026. This covers features 2 and 3 in `docs/feature-requests.md`, plus what the user added in conversation:

- **Kept separate from Savings** (the user's choice). Where lent money came from, and where repayments went, are recorded on the due itself and don't touch Savings.
- **Instalments are entered as a monthly EMI plus the last EMI date.** Payoff works out the count and the total to receive, and the screen shows that total.
- **Instalments can be "Already running"**, with some EMIs received before tracking starts.
- **One-time amounts go both ways:** someone owes you, or you owe someone and must clear it in one go.

## Why

The user has lent money and bought things for people, and wants to know what's still to come back and when:

- a mobile bought for someone, repaid in monthly EMIs
- ₹50,000 lent to someone in need (₹35,000 of Dady's and ₹15,000 of their own), with a promised return date that moves when the person postpones

They also want a reminder list of small debts they themselves owe. Their own bank loans are already tracked in Loans, so this is only for informal debts.

## Goals

- **One section, "Dues"**, with two groups: **They owe you** and **You owe**.
- **Instalments** (They owe you only):
  - The user enters the monthly EMI and the last EMI date. The first EMI date defaults to one month after the date given.
  - Payoff works out the number of EMIs, each due date, and the **total to receive** (EMI × count). The total is shown prominently.
  - **Already running:** the user enters the EMI, the next EMI date, the last EMI date and how many EMIs were already received. The totals include the earlier EMIs ("6 of 12 received").
- **One-time** (either direction):
  - an amount, a date given or borrowed, and a date to settle by
  - the date can be changed at any time, and each change is kept as history ("Was 31 Dec, moved to 15 Jan")
  - "They owe you" one-time dues can record where the money came from ("Dady ₹35,000, Irfan ₹15,000"), for reference only
- **Money received or paid:** each payment has a date, an amount and a note ("kept in locker", "spent on rent"). Part payments are fine.
  - For instalments, money fills the oldest unpaid EMI first, and each EMI shows paid, partly paid, due or overdue.
  - Paying more than is left is blocked.
- **Totals:** each due shows the total, what's received or paid, and what's left. The top of the section shows the totals for each group. A Dashboard card shows both totals and the next item due or overdue.
- **Mark settled:** closes a due that won't be paid in full (forgiven or written off), with a note. The leftover is shown as "₹X forgiven" and no longer counts in the totals. It can be undone.
- Syncs through Google Drive and is included in backups.

## Non-goals

- Links to Savings places or the cash book (the user chose separate).
- Interest on informal dues.
- Instalments in the "You owe" direction; the user's own EMIs live in Loans.
- Reminders or notifications. The static app has no push service; overdue items are highlighted in the app instead.

## Anti-goals

- A total or "left" figure that's typed in instead of calculated.
- Netting the two groups into one confusing number. "They owe you" and "You owe" stay separate.
- Status colours outside dues. Paid, partly paid and overdue are EMI-style statuses here, so they use the status colours, always with an icon or label (as AGENTS.md requires).

## Constraints

These are the same as the Savings and cash book designs:

- Static export. Ids go in the query string, and URLs are built with `to.*`.
- Writes go through services via `mutate`. Inside a transaction, services use the transaction's handle (see the deadlock note in the Savings work).
- Migration **version 6, `dues`**.
- Money is in paise, dates are `YYYY-MM-DD`.
- Sync works on whole rows, hard deletes leave tombstones, and the merge drops orphans.

## Approaches

1. **A simple schedule of its own (chosen).** Equal monthly EMIs from the first or next EMI date to the last EMI date, with no interest.
2. **Reuse the loan engine at 0% interest.** Rejected: its prepayment and correction tools are built for banks, and would clutter informal lending.

## Design

### Data: migration v6 `dues`

```sql
CREATE TABLE dues (
  id             TEXT PRIMARY KEY,
  direction      TEXT NOT NULL CHECK (direction IN ('to_me','by_me')),   -- they owe you / you owe
  kind           TEXT NOT NULL CHECK (kind IN ('instalments','one_time')),
  person_name    TEXT NOT NULL CHECK (length(person_name) BETWEEN 1 AND 40),
  title          TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),   -- what it was for
  started_on     TEXT NOT NULL,                  -- date given, bought or borrowed
  amount_paise   INTEGER CHECK (amount_paise IS NULL OR amount_paise > 0),  -- one_time
  due_on         TEXT,                           -- one_time: current settle-by date
  emi_paise      INTEGER CHECK (emi_paise IS NULL OR emi_paise > 0),        -- instalments
  first_due      TEXT,                           -- instalments: first EMI still to come
  last_due       TEXT,                           -- instalments
  prior_received INTEGER NOT NULL DEFAULT 0 CHECK (prior_received BETWEEN 0 AND 479),  -- running: EMIs received before tracking
  sources_json   TEXT,                           -- one_time to_me: [{"name":"Dady","amount":3500000}, …]
  settled_on     TEXT,                           -- marked settled without full payment
  settle_note    TEXT,
  notes          TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  CHECK (kind = 'one_time' OR direction = 'to_me'),
  CHECK (kind <> 'one_time' OR (amount_paise IS NOT NULL AND due_on IS NOT NULL)),
  CHECK (kind <> 'instalments' OR (emi_paise IS NOT NULL AND first_due IS NOT NULL AND last_due IS NOT NULL))
);

CREATE TABLE due_payments (
  id           TEXT PRIMARY KEY,
  due_id       TEXT NOT NULL REFERENCES dues(id) ON DELETE CASCADE,
  paid_on      TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  note         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_due_payments ON due_payments(due_id, paid_on);

CREATE TABLE due_date_changes (
  id         TEXT PRIMARY KEY,
  due_id     TEXT NOT NULL REFERENCES dues(id) ON DELETE CASCADE,
  from_date  TEXT NOT NULL,
  to_date    TEXT NOT NULL,
  reason     TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_due_date_changes ON due_date_changes(due_id, created_at);
```

### Calculations (pure): `src/features/dues/utils/dues.ts`

- `instalmentDates(firstDue, lastDue) → ISODate[]`:
  - EMI k falls on `firstDue` + k months, clamped to month end using `firstDue`'s day, with the count = (last month − first month) + 1
  - the final date is `lastDue` itself
  - fails if `lastDue` is before `firstDue`, or the count is over 120
- `summarizeDue(due, payments, asOf) → DueSummary`, with:
  - `total`: `emi × (prior + count)` for instalments, `amount` for one-time
  - `paid`: `emi × prior` + the sum of payments (one-time: the sum of payments)
  - `left`: `max(0, total − paid)`, or 0 once settled; `forgiven` is what was left when it was marked settled
  - `status`: `'settled' | 'overdue' | 'due_today' | 'upcoming'`
  - for instalments: `schedule: { number, dueDate, amount, paid, status: 'paid'|'partial'|'pending'|'overdue' }[]`, where payments fill the oldest unpaid EMI first and numbering continues after the earlier EMIs (EMI 7 when 6 were received before); also `nextDue`
  - for one-time: `daysLeft`, negative when overdue
- `summarizeDues(dues, payments, changes, asOf) → { toMe: { total, left, items }, byMe: { total, left, items }, settled: items }`. Items are sorted overdue first, then by next due date.

Reference figures:

- **New instalments:** a mobile with EMI ₹2,000, first EMI 5 Jan 2027, last EMI 5 Dec 2027. That's 12 EMIs, ₹24,000 in total. After ₹5,000 is received: EMIs 1 and 2 paid, EMI 3 partly paid (₹1,000), ₹19,000 left.
- **Running instalments:** 6 EMIs already received, EMI ₹2,000, next 5 Jan 2027, last 5 Jun 2027. That's 6 remaining, 12 in all, ₹24,000 total, ₹12,000 paid and ₹12,000 left. The next EMI is numbered 7.
- **One-time:** ₹50,000 due 15 Jan 2027. As of 7 Dec 2026 there are 39 days left. After a ₹10,000 payment, ₹40,000 is left.

### Service: `src/features/dues/services/duesService.ts`

Each function validates with zod and runs in one transaction.

- `createDue(ctx, input)` and `updateDue(ctx, id, input)`, where the input has:
  - direction, kind, person name, title, started on, notes
  - one-time: amount, due on, and sources (only for `to_me`; each a name of 1–40 characters and an amount above 0; if given, they must add up to the amount, otherwise `VALIDATION` "The sources add up to ₹X, not ₹Y")
  - instalments: EMI, first due, last due, prior received
  - In `updateDue`, a different `due_on` also records a date change.
- `changeDueDate(ctx, id, newDate, reason)`: one-time dues only. It records a change from the current to the new date and updates `due_on`. Choosing the same date fails with `VALIDATION`.
- `recordPayment(ctx, { dueId, paidOn, amount, note })`, `updatePayment` and `deletePayment`:
  - an amount greater than what's left (the edited payment excluded) fails with `OVERPAYMENT` "Only ₹X is left"
  - a date after today fails with `FUTURE_DATE`
  - payments aren't allowed on a settled due (`DUE_SETTLED`)
- `settleDue(ctx, id, note)` and `reopenDue(ctx, id)`.
- `deleteDue(ctx, id)`: tombstoned; payments and changes cascade.
- `listDues(ctx) → DuesState { dues, payments, changes, summary }`.

### State, sync and backup

- `useAppStore.refresh()` loads `dues`.
- `SYNC_TABLES` gets `'dues', 'due_payments', 'due_date_changes'`, and the merge drops payments and changes whose due is gone.
- `BACKUP_TABLES` gets the three tables before `app_settings`. Older backups without them restore, as already handled.

### Screens and routes

| Route | Page |
| --- | --- |
| `dues` `/dues/` | Two groups, **They owe you** and **You owe**, each with its total left. **Settled** is listed at the bottom. Buttons: "Someone owes me" and "I owe someone". |
| `newDue({ direction })` `/dues/new/` | The form. |
| `due(id)` `/dues/item/?id=` | The figures (total to receive or pay, received or paid, left). Instalments show the EMI list with statuses; one-time dues show the settle-by date, **Change date**, and the date history. Also: sources, payments, and actions (Record money received or paid, Mark settled or Reopen, Edit, Delete). |
| `editDue(id)` `/dues/edit/?id=` | The same form. |
| `newDuePayment({ dueId })` `/dues/payment/new/` and `duePayment(id)` `/dues/payment/?id=` | Record, edit or delete a payment. |

**Due form:**

- **Direction:** They owe me, or I owe them (fixed when editing).
- **Type:** In monthly EMIs, or In one go. "I owe them" offers only "In one go".
- **Person:** a name, with quick-pick chips of names used before.
- **What for**, and **Date**.
- **EMIs:**
  - **New / Already running** chips
  - **Monthly EMI**
  - **First EMI date** (default: one month after the date); for running, **Next EMI date**
  - **Last EMI date**
  - for running, **EMIs already received**
  - a live summary, for example "12 EMIs of ₹2,000. You'll receive ₹24,000 in all." For running: "6 EMIs left of 12. ₹12,000 still to come, ₹24,000 in all."
- **One go:** **Amount**, **Settle by** date, and for "They owe me" an optional **Money came from** list (name and amount rows, "+ Add").
- **Notes** (optional).

**List rows:**

- instalments: "Mobile for Sameer", "₹19,000 left", "3 of 12 received, next ₹2,000 on 5 Feb"
- one-time: "Loan to Sameer", "₹40,000 left", "Due 15 Jan (moved once)" / "Overdue by 3 days"

**Everywhere else:**

- Dashboard: a **Dues** card showing "They owe you ₹X" and "You owe ₹Y", plus the most urgent item. It appears once there's at least one open due, after the Savings card.
- Add page: a **Dues** section with "Someone owes me", "I owe someone" and "Record money received or paid" (that last one opens the Dues list to pick an item).
- Shell:
  - `SECTIONS` gains `/dues`
  - `TOOLS` gains "Dues" with the `swap-vertical` icon
  - `/dues/new`, `/dues/edit` and `/dues/payment/new` count as forms

### Tests

- **Unit:**
  - the reference figures
  - `instalmentDates`: month-end clamping (31 Jan, then 28 Feb, then 31 Mar) and `lastDue` before `firstDue`
  - oldest-first allocation and overdue status with `asOf`
  - settled totals
  - sorting
- **Integration:**
  - create both kinds and both directions
  - validation: instalments with "by_me", sources that don't add up, a last date before the first
  - payments and `OVERPAYMENT`
  - `changeDueDate` history, including through `updateDue`
  - settle, reopen, and delete with cascade
  - a sync round trip and the merge cascade
  - backup round trip and old backups
  - schema version 6

## Calls made while writing this (not discussed)

- The section is called **Dues**, with groups "They owe you" and "You owe".
- The person is a typed name with quick picks, not linked to Savings people, because the user chose to keep things separate.
- "Where the money came from" applies to one-time dues they owe you, and the amounts must add up to the loan.
- The first EMI date defaults to one month after the date given, and can be changed.
- Paying more than what's left is blocked.
- "Mark settled" covers both forgiving someone and being forgiven, and it can be undone.
- Instalment EMIs use the paid, partly paid and overdue status colours, like loan EMIs.

## Left to the builder

Component split, exact copy, icons, and error code names beyond `OVERPAYMENT`, `FUTURE_DATE` and `DUE_SETTLED`.
