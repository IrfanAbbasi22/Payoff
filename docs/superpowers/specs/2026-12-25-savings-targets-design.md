# Savings targets: a deposit plan that steps up, with every deposit tracked

Design, 25 December 2026. The feature brief came from the user; the choices below were approved in conversation (component tests with Testing Library and happy-dom, the happy path as a full-stack integration test, payouts to a loan recorded as an EMI payment).

## Why

The user saves towards targets with a plan: "₹50 in week one, ₹50 more every week, for a year", or "₹1 lakh in 12 months". They want the app to lay out each deposit, tick them off, show whether they're on track, and send the money to a debt (a "You owe" entry or a loan) when it's ready.

## Goals

- **Target types**, each a pure function that builds the deposits: weekly or monthly **step-up**, **flat**, **goal-first** (a total and a deadline; the app offers a flat plan and a step-up plan) and **step-down** (start high, decrease).
- **Deposits**: mark a period paid in one tap (the planned amount), edit the amount, mark it missed or skipped, add extra deposits with a source.
- **Missed-period rule** per target: carry the amount to the next period, spread it over the remaining periods, or drop it.
- **Pause and resume**: the dates of every period not yet recorded move by the length of the pause.
- **Payouts** to a linked "You owe" entry or loan, recorded on both sides in one transaction.
- A list with totals and "On track / Behind by", a detail page with dots, a schedule table and a planned-vs-actual chart, and one line on the Dashboard.

## Non-goals

- Interest on savings, links to bank accounts (the account is a free-text label), reminders.
- Other frequencies than weekly and monthly.
- Marking periods missed automatically.

## Anti-goals

- A stored schedule that two devices regenerate differently. The schedule is always derived.
- A status inferred from a date: an unpaid period past its date is shown as overdue, never as missed.
- Floating-point money.

## Design

### Facts, and a schedule worked out from them

As with loans (`replayLoan`), the target stores its terms and the facts; `src/lib/engine/targets` derives the schedule.

- `savings_targets`: the terms (kind, frequency, start date, number of periods, start amount, step, optional goal total), the missed rule, an optional link (`alloc_due_id` or `alloc_loan_id`), label, colour, icon, notes and `archived_on`.
- `target_deposits`: one row per period acted on (paid, part paid, missed, skipped), keyed `<target id>#<seq>` so two devices that record the same period merge into one row, plus extra deposits (`seq` NULL, UUID id). A period row keeps the planned amount at the time it was recorded, so later changes to the plan never rewrite it.
- `target_pauses`: `paused_on` and `resumed_on` (NULL while paused).
- `target_payouts`: the amount sent, and the id of the due payment or EMI payment it created.

Paused, completed and active are derived; only archiving is stored.

### Rules

- Period dates: weekly adds 7 days; monthly keeps the start day and clamps to the month's last day (`addMonthsClamped`).
- Amounts: `start + step × (i − 1)`. A goal-first target's last period takes the remainder, so the total is exact.
- Goal-first flat: the total over the periods rounded up to the rupee; the last period is adjusted. Goal-first step-up: from a chosen first amount, the step that reaches the total, rounded down to the rupee; the last period is adjusted.
- Missed, in sequence order: **carry** adds the period's planned amount to the next later period; **spread** shares it among all later periods (to the paisa, the remainder on the last); **skip** drops it. A later period recorded before the miss takes no part (its stored amount predates it); one recorded after already holds its share. A **skipped** period is always dropped.
- A pause moves every period whose date is on or after the pause by its length in days (to today while still paused).
- On track: deposits so far against the planned amount of periods due by today. Streak: consecutive fully paid periods, back from the latest one due.
- Projected completion: the date at which deposits so far plus the remaining planned periods reach the target.

### Payouts

Recorded through the existing dues and loan payment services, called with the transaction's handle so everything commits or rolls back together. A loan payout pays the oldest unpaid EMI, up to what is due on it.

### Schema

Migration v10 `savings_targets`. All four tables sync; their children go with a deleted target in the merge.
