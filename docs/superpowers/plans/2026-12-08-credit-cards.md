# Credit cards implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the user add credit cards with a total limit and the current outstanding. Payoff shows each card's available amount and the totals across all cards, on a Credit cards screen and on the Dashboard.

**Architecture:** A new feature, `src/features/cards`, built the same way as Savings and Dues:

- one table (migration v7)
- a pure summary utility
- a service for every write
- a `cards` slice in `useAppStore`
- sync and backup through the existing machinery

**Tech Stack:** Next.js 16 static export, TypeScript, sql.js / node:sqlite, zod 4, zustand, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-credit-cards-design.md`

## Global Constraints

- Money is in paise, dates are `YYYY-MM-DD`, and writes go through `mutate`.
- Inside `ctx.db.transaction(async (tx) => …)`, use only `tx`, never `ctx.db`, or sql.js deadlocks.
- Labels are in sentence case. Don't use "A · B" meta strings.
- No status colours on cards. The usage bar uses `ProgressBar`'s default trust-blue fill.
- No card numbers are stored or asked for.
- Card outstanding is never added to the Dashboard hero, which covers loans only.
- The schema version becomes 7, so the `user_version` assertions of 6 in `tests/integration/loans-payments.test.ts:62` and `tests/integration/sqljs-db.test.ts:14` change to 7.
- Work on a local `credit-cards` branch made from `main`. Don't commit unless the user asks.
- Finish with `npm run check` and `npm run build`. Routing and config change in this work.

## Review Focus

1. **Over the limit:** a card with ₹52,000 outstanding on a ₹50,000 limit shows ₹0 available and "Over limit by ₹2,000", with the bar full. The other cards' available amounts are unchanged. Pinned by Task 1's `over limit` test.
2. **Editing anything except the outstanding keeps the "Updated" date.** Changing the case of a card's own name ("hdfc" to "HDFC") is not a duplicate. Pinned by Task 2's `update keeps the date` test.
3. **The bill is paid off:** setting the outstanding to 0 is accepted, moves the date to today, and shows the full limit as available. Pinned by Task 2's `outstanding to zero` test.
4. **No cards:** zero totals and a `used` of 0 (never `NaN`). The Dashboard card is hidden, and "Update outstanding" on the Add page is disabled. Pinned by Task 1's `no cards` test and checked by hand in Task 4.
5. **A blank outstanding field** in the form saves as ₹0, while a blank limit shows "Enter the total limit" under the field. The service rejects a missing limit, which is pinned by Task 2's `validation` test. The form's conversion is checked by hand in Task 3.

---

### Task 1: Types and calculations

**Files:**

- Create: `src/types/cards.ts`, `src/features/cards/utils/cards.ts`
- Test: `tests/unit/cards.test.ts`

**Interfaces (produces):**

```ts
// src/types/cards.ts
export interface CreditCard {
  id: string;
  name: string;
  limit: Paise;
  outstanding: Paise;
  /** The day the outstanding figure was last entered. */
  outstandingOn: ISODate;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface CardSummary { card: CreditCard; available: number; overLimit: number; /** 0..1, for the bar */ used: number }
export interface CardsSummary { limit: number; outstanding: number; available: number; overLimit: number; items: CardSummary[] }
export interface CardsState { cards: CreditCard[]; summary: CardsSummary }

// src/features/cards/utils/cards.ts
export function summarizeCard(card: CreditCard): CardSummary
export function summarizeCards(cards: CreditCard[]): CardsSummary   // items keep the order given
/** The live line in the form: "₹75,000 available" or "Over limit by ₹2,000". */
export function availableLine(limit: number, outstanding: number): string
```

**Rules (from the spec):**

- `available = max(0, limit − outstanding)`
- `overLimit = max(0, outstanding − limit)`
- `used = min(1, outstanding / limit)`
- The total `available` is the **sum of each card's `available`**, not total limit minus total outstanding.

**Steps:**

- [ ] **Step 1: Write the failing tests** in `tests/unit/cards.test.ts`, with a `card(over: Partial<CreditCard>)` builder.
  - `reference figures`: HDFC (limit 10000000, outstanding 2500000) and ICICI (limit 5000000, outstanding 5200000). `summarizeCards` gives `{ limit: 15000000, outstanding: 7700000, available: 7500000, overLimit: 200000 }`, and the items are in the given order.
  - `over limit`: the ICICI summary is `{ available: 0, overLimit: 200000, used: 1 }`. HDFC's `used` is `0.25`.
  - `no cards`: `summarizeCards([])` gives zeros and `items: []`. `summarizeCard` on outstanding 0 gives `used` 0 and `available` equal to the limit.
  - `available line`: `availableLine(10000000, 2500000)` is `'₹75,000 available'`, and `availableLine(5000000, 5200000)` is `'Over limit by ₹2,000'`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/cards.test.ts`. Expect FAIL (the module isn't found).
- [ ] **Step 3:** Implement the types and the three functions. Use `formatINR` from `@/utils/format`.
- [ ] **Step 4:** Run `npx vitest run tests/unit/cards.test.ts`. Expect PASS.

---

### Task 2: Storage, service, sync and backup

**Files:**

- Modify: `src/lib/db/migrations.ts` (append version 7), `src/features/sync/utils/merge.ts` (`SYNC_TABLES`), `src/features/settings/services/backupService.ts` (`BACKUP_TABLES`), `tests/integration/loans-payments.test.ts:62`, `tests/integration/sqljs-db.test.ts:14`
- Create: `src/lib/db/queries/cards.ts`, `src/features/cards/schemas/cardsSchemas.ts`, `src/features/cards/services/cardsService.ts`
- Test: `tests/integration/cards.test.ts`

**Interfaces:**

- Consumes: `CreditCard`, `CardsState` and `summarizeCards` from Task 1.
- Produces:

```ts
// src/features/cards/schemas/cardsSchemas.ts
export const cardInputSchema   // { name, limit, outstanding, notes }
export type CardInput = z.input<typeof cardInputSchema>   // { name: string; limit: number | null; outstanding: number; notes: string | null }

// src/features/cards/services/cardsService.ts
export async function createCard(ctx: ServiceContext, input: CardInput): Promise<string>
export async function updateCard(ctx: ServiceContext, id: string, input: CardInput): Promise<void>
export async function deleteCard(ctx: ServiceContext, id: string): Promise<void>
export async function listCards(ctx: ServiceContext): Promise<CardsState>
export type { CardInput }

// src/lib/db/queries/cards.ts
export const cardsRepo: { list; get; findByName(db, name, exceptId?); insert; update; remove(db, id, timestamp) }
```

**Decisions:**

- **Migration** `{ version: 7, name: 'credit_cards' }`. Use the `CREATE TABLE credit_cards` from the spec exactly, with a one-line comment above it.
- **`cardsRepo`** follows `namedRepo` in `src/lib/db/queries/savings.ts`:
  - `list` orders by `created_at ASC, id ASC`.
  - `findByName` compares `lower(trim(name))` and skips `exceptId`.
  - `remove` calls `recordTombstone(db, 'credit_cards', id, timestamp)`.
- **Schema:**
  - `name`: trimmed, `min(1, 'Enter a name')`, `max(40, 'Keep it under 40 characters')`.
  - `limit`: `paise.positive('Must be more than zero').max(MAX_PAISE).nullish()`, plus a `superRefine` issue `'Enter the total limit'` when it's missing.
  - `outstanding`: `z.number().int().min(0, 'Cannot be negative').max(MAX_PAISE)`.
  - `notes`: `optionalText(200)`.
- **Errors:**
  - A duplicate name throws `ServiceError('VALIDATION', \`You already have a card called ${name}\`, { name: 'You already have a card with this name' })`.
  - A missing id throws `ServiceError('NOT_FOUND', 'Card not found')`.
- **`outstanding_on`:**
  - `createCard` sets it to `today(ctx)`.
  - `updateCard` reads the card inside the transaction and sets it to `today(ctx)` only when `outstanding` differs. Otherwise it keeps the stored date.
- **Sync and backup:** add `'credit_cards'` at the end of `SYNC_TABLES`. In `BACKUP_TABLES`, add it just before `'app_settings'`. No merge cascade is needed, because the table has no children.

**Steps:**

- [ ] **Step 1: Write the failing tests** in `tests/integration/cards.test.ts`. Copy the `open`, `clock` and `failure` helpers from `tests/integration/dues.test.ts`. The clock starts on 8 Dec 2026, so `today` is `'2026-12-08'`.
  - `create and list`: create HDFC (10000000 / 2500000) and ICICI (5000000 / 5200000). `listCards` returns both in that order, with `outstandingOn: '2026-12-08'` and `summary.available` 7500000.
  - `validation`: each of these fails with `VALIDATION`:
    - a limit of 0
    - a limit of `null`, with the field message `'Enter the total limit'`
    - an outstanding of -100
    - an empty name
    - `' hdfc '` when "HDFC" already exists, with the message `'You already have a card called hdfc'`
  - `update keeps the date`:
    - Create on 8 Dec. Move the clock to 10 Dec. Update the name to `'HDFC Millennia'` and the limit to 12000000, with the outstanding unchanged. `outstandingOn` stays `'2026-12-08'`.
    - Rename it to `'hdfc millennia'`, its own name in a different case. This succeeds.
  - `outstanding to zero`: on 10 Dec, update the outstanding to 0. `outstandingOn` becomes `'2026-12-10'`, and `available` equals the limit.
  - `delete`:
    - `deleteCard` removes the card and leaves a `sync_tombstones` row for `credit_cards`.
    - `updateCard` and `deleteCard` on an unknown id fail with `NOT_FOUND`.
  - `sync round trip`:
    - `readLocalSyncData(a.db).tables.credit_cards` has 2 rows. After `applySyncData(b, data)`, `listCards(b)` equals `listCards(a)`.
    - Delete one card on `a` at a later clock time. `mergeSyncData(a data, b data).tables.credit_cards` then has 1 row.
  - `backup round trip, and old backups`:
    - `createBackup(a).tables.credit_cards` has 2 rows. Restoring it into `b` gives the same `listCards`.
    - A copy with `schemaVersion: 6` and the `credit_cards` key deleted restores into `c` with `cards: []`.
- [ ] **Step 2:** Run `npx vitest run tests/integration/cards.test.ts`. Expect FAIL (the module isn't found).
- [ ] **Step 3:** Add migration 7, then implement `cardsRepo`, `cardInputSchema` and the four service functions using the decisions above. Add the table to `SYNC_TABLES` and `BACKUP_TABLES`.
- [ ] **Step 4:** Change the two `user_version` assertions from 6 to 7.
- [ ] **Step 5:** Run `npx vitest run tests/integration`. Expect PASS, including the existing dues, savings, sync and backup suites.
- [ ] **Step 6:** Run `TEST_DB=sqljs npx vitest run tests/integration/cards.test.ts`. Expect PASS on the engine the app itself uses.

---

### Task 3: Store, routes and the Credit cards screens

**Files:**

- Modify: `src/hooks/useAppStore.ts`, `src/config/routes.ts`, `src/components/ui/icons.tsx`, `src/components/layout/Shell.tsx`
- Create:
  - `src/features/cards/components/CardForm.tsx`
  - `src/features/cards/components/CardRow.tsx`
  - `src/app/cards/page.tsx`
  - `src/app/cards/new/page.tsx`
  - `src/app/cards/edit/page.tsx`

**Interfaces:**

- Consumes: `CardsState`, `CardSummary` and `availableLine` from Task 1. `createCard`, `updateCard`, `deleteCard`, `listCards` and `CardInput` from Task 2.
- Produces:

```ts
// useAppStore: new slice, loaded in refresh() with listCards(ctx)
cards: CardsState   // default { cards: [], summary: { limit: 0, outstanding: 0, available: 0, overLimit: 0, items: [] } }

// routes.ts
cards: '/cards/',
newCard: '/cards/new/',
editCard: (id: string) => withQuery('/cards/edit/', { id }),

// icons.tsx
card: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M7 15h4',

// CardForm.tsx
export interface CardFormValues { name: string; limit: string; outstanding: string; notes: string }
export function emptyCardForm(): CardFormValues
export function cardToForm(c: CreditCard): CardFormValues
export function CardForm(props: { initial: CardFormValues; submitLabel: string; onSubmit: (input: CardInput) => Promise<void> }): JSX.Element

// CardRow.tsx
export function CardRow({ s }: { s: CardSummary }): JSX.Element
```

**Decisions:**

- **Shell:** `TOOLS` gains `{ href: to.cards, label: 'Credit cards', icon: 'card' }` after Dues. `SECTIONS` gains `{ path: '/cards', tab: to.dashboard }`.
- **`CardForm`** follows `DueForm`'s submit and error handling: `ServiceError.fields` go under the fields, and other errors go in a form-level message.
  - Fields: `TextField` "Card name" (placeholder `'e.g. HDFC Millennia'`), `MoneyField` "Total limit", `MoneyField` "Current outstanding", and `TextField` "Notes".
  - Converting to paise:
    - The limit is `Math.round(parseAmount × 100)`, or `null` when blank.
    - A blank outstanding is `0`.
    - Blank notes are `null`.
  - Under the amounts, show `availableLine(...)` once the limit parses to a value above 0. Use `textMuted` normally and `danger` when over the limit, since over-limit is a warning, not an EMI status.
- **`CardRow`** is a `ListRow` linking to `to.editCard(card.id)`:
  - Title: the card name.
  - Subtitle, in a `Stack`:
    - `'₹75,000 available of ₹1,00,000'`, or `'Over limit by ₹2,000'` when `overLimit > 0`
    - a `ProgressBar` with `value={s.used}` and `label={\`${name}: ${Math.round(s.used * 100)}% of the limit used\`}`
    - `\`${formatINR(outstanding)} outstanding, updated ${formatDate(outstandingOn, 'd MMM')}\``
- **`/cards/`** (`CardsScreen`, `back={to.dashboard}`):
  - With no cards, show an `EmptyState` with icon `card`, title `'Keep an eye on your credit cards'` and body `'Add each card with its limit and what you owe on it now. Payoff shows what's still available.'`, plus an **Add a card** button.
  - Otherwise, show a `section.hero`, as on the Dues page:
    - label "Available", then `Amount` of `summary.available`
    - a row: `of ${formatINR(limit)} total limit` and `${formatINR(outstanding)} outstanding`
    - `Over limit by ₹X` when `summary.overLimit > 0`
  - Below the hero: an **Add a card** `btn btn-primary btn-sm` link, then `Card list` with a `CardRow` per item, separated by `Divider`s.
- **`/cards/new/`** has the title "Add a card". It saves with `mutate((ctx) => createCard(ctx, input))`, then `nav.replace(to.cards)`.
- **`/cards/edit/`**:
  - It reads `id` with `useParam`. An unknown id shows the "Not found" `EmptyState`, as on the edit-due page.
  - The title is the card name. Saving runs `updateCard`, then `nav.back(to.cards)`.
  - Below the form, a "Delete card" button confirms with `Alert.alert('Delete this card?', 'Its limit and outstanding are removed from Payoff.', [Cancel, Delete (destructive)])`, then runs `deleteCard` and `nav.replace(to.cards)`.

**Steps:**

- [ ] **Step 1:** Add the store slice, routes, icon and Shell entries.
- [ ] **Step 2:** Build `CardForm` and `CardRow`.
- [ ] **Step 3:** Build the three pages.
- [ ] **Step 4:** Run `npm run check`. Expect typecheck, lint and all tests to pass.
- [ ] **Step 5:** In `npm run dev`, open `/cards/`. Check each of these:
  - The empty state shows.
  - Add HDFC with limit 100000 and outstanding 25000. Then add ICICI with limit 50000 and a blank outstanding. ICICI saves at ₹0.
  - Edit ICICI's outstanding to 52000. The hero shows Available ₹75,000, of ₹1,50,000 total limit, ₹77,000 outstanding, and Over limit by ₹2,000. ICICI's row shows "Over limit by ₹2,000" with a full bar.
  - A blank limit shows "Enter the total limit", and a duplicate name shows its message.
  - Delete asks first.
  - "Credit cards" is in the side menu.
  - Check both light and dark themes, at phone width.

---

### Task 4: Dashboard, Add page, docs and final checks

**Files:**

- Create: `src/features/cards/components/CardsCard.tsx`
- Modify: `src/app/(tabs)/page.tsx`, `src/app/add/page.tsx`, `docs/feature-requests.md`

**Interfaces:**

- Consumes: `CardsState` and the `cards` store slice, plus `to.cards`, `to.newCard`, `to.editCard` and the `card` icon from Task 3.
- Produces: `export function CardsCard({ cards }: { cards: CardsState }): JSX.Element`

**Decisions:**

- **`CardsCard`** has the same structure as `SavingsCard`: a `Card` wrapping a `Link` to `to.cards`.
  - A heading "Credit cards", with a caption "1 card" or "N cards" (use `pluralize`).
  - `Amount` of `summary.available` (`variant="title"`), with the caption "Available".
  - Rows for "Total limit" and "Outstanding". Add an "Over limit" row in `danger` only when `overLimit > 0`.
- **Dashboard:** render `{cards.cards.length > 0 ? <CardsCard cards={cards} /> : null}` right after the `DuesCard` line in **both** places (`page.tsx:72` and `:171`).
- **Add page:** a "Credit cards" section after Dues.
  - `Option` with icon `add-circle`: "Add a card", body "Its limit and what you owe on it now". It goes to `to.newCard`.
  - `Option` with icon `card`: "Update outstanding". Its body is the card's name when there's one card, "Pick the card on the next screen" when there are several, and "Add a card first" when there are none.
    - It's `disabled` with no cards.
    - With one card it goes to `to.editCard(id)`, otherwise to `to.cards`.
- **`docs/feature-requests.md`:** add the table row `| 6 | Credit cards: limit, outstanding and available | **Built** (design: \`superpowers/specs/2026-12-08-credit-cards-design.md\`) |`.

**Steps:**

- [ ] **Step 1:** Build `CardsCard` and add it to both Dashboard branches.
- [ ] **Step 2:** Add the Add page section and the feature-requests row.
- [ ] **Step 3:** In `npm run dev`, check each of these:
  - The Dashboard shows the card with Available ₹75,000, Total limit ₹1,50,000, Outstanding ₹77,000 and Over limit ₹2,000.
  - The loans hero figure is unchanged.
  - The card appears with no loans too.
  - After deleting every card, the Dashboard card disappears and "Update outstanding" is disabled.
  - With one card, "Update outstanding" opens its form.
- [ ] **Step 4:** Run `npm run check`. Expect PASS.
- [ ] **Step 5:** Run `npm run build`. Expect a static export in `out/` that includes `cards/index.html`, `cards/new/index.html` and `cards/edit/index.html`, with `postbuild` finishing without errors.
