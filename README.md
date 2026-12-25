# Payoff

A personal, offline-first loan and EMI tracker that runs in the browser and installs to your phone or computer's home screen. Built with Next.js and TypeScript.

It tracks every active loan, the monthly EMIs, partial payments, prepayments (reduce EMI or reduce tenure), lender balance corrections, and progress toward being debt-free. Data is kept on the device and saved to a private file in your own Google Drive, so your phone and computer stay in step.

Step-by-step setup (run locally, Google sign-in, go live, add to the home screen): [docs/setup-guide.md](docs/setup-guide.md).

Credentials and deploying to GitHub Pages, in brief: [docs/deployment.md](docs/deployment.md).

Looking after your data (backups, sync, iPhone, privacy): [docs/handbook.md](docs/handbook.md). Going live checklist: [docs/go-live.md](docs/go-live.md).

## How it works

- **Web app, installable.** A static Next.js export (`output: 'export'`) with a web app manifest and a service worker, so browsers offer **Install** / **Add to Home Screen**. Once loaded it works offline, and it shows a **Reload** banner when a new version is deployed.
- **Data on the device.** SQLite compiled to WebAssembly ([sql.js](https://sql.js.org)) with the database file kept in IndexedDB. Only one tab can hold the data at a time, so two tabs can't overwrite each other.
- **Google Drive sync.** Sign in with Google (Google Identity Services, `drive.appdata` scope). Payoff keeps one JSON file in Drive's hidden app folder and can't see any of your other files. It syncs when the app opens or comes back to the front, a few seconds after each change, and when you tap the sync status in the header. Changes from different devices are merged record by record; nothing is overwritten wholesale.
- **No server.** The build is plain files you can host anywhere (GitHub Pages via `.github/workflows/pages.yml`).

## Calculation engine

`src/lib/engine` is pure TypeScript with no React or database imports, so every rule is unit-tested.

- **Money** is integer paise (`₹1 = 100`), rates are basis points (`18% = 1800`). No floating-point rupees are stored.
- **Facts vs projection.** EMI payments, prepayments, lender corrections and terms changes are dated facts. `replayLoan(terms, facts, asOf)` replays them into the schedule, outstanding balance and totals. Facts are never rewritten; the schedule is always re-derived.
- **Reducing balance**: interest = opening × annual% / 12 / 100 per cycle, EMI = P·r·(1+r)^n / ((1+r)^n − 1), zero-rate loans are P / n. The final EMI absorbs rounding.
- **Flat rate**: equal interest on the principal every month. Prepayments re-spread it on the reduced principal and are flagged as estimates.
- **Mid-cycle prepayments and corrections** (accrual `daily`): the cycle's interest is the monthly rate × the day-weighted average balance. With `next_cycle` accrual they take effect from the next EMI cycle.
- **Reduce EMI** keeps the remaining installments and recomputes the EMI. **Reduce tenure** keeps the EMI and recomputes the count.
- **Interest saved** is computed by replaying the loan without the prepayment, attributed to each prepayment in date order so the parts add up.
- **Lender balance correction** resets the balance on its date. It is the latest confirmed figure; everything after it is an estimate.
- **Loans added part-way** ("Already running") start their record at the last paid EMI. You enter the EMIs left, the current EMI and the last EMI from the lender's calendar. The principal owed then is the present value of those EMIs, ΣE/(1+r)^k for k = 1…n−1 plus L/(1+r)^n, so the replay gives the lender's schedule back to the rupee. `prior_emis` keeps the lender's EMI numbering ("EMI 7 of 15"). The EMI-versus-terms check is skipped, because the EMI is the lender's and a smaller last EMI is expected.
- **Status** is never inferred as paid from a due date. Paid needs recorded payments covering the EMI; partial payments cover interest first.
- **Dates** are calendar dates (`YYYY-MM-DD`). EMI day 29–31 clamps to month end; broken-period interest uses actual/365 or 366 per day.

## Savings targets

A target is a plan of deposits ("₹50, then ₹50 more every week for 52 weeks") and a record of what was actually paid. Design: [docs/superpowers/specs/2026-12-25-savings-targets-design.md](docs/superpowers/specs/2026-12-25-savings-targets-design.md).

**Data model** (migration v10; every table syncs and is backed up):

| Table | Holds |
| --- | --- |
| `savings_targets` | The plan: `kind`, `frequency`, `start_date`, `period_count`, `start_paise`, `step_paise` (negative for step down), `goal_paise` (goal first only), plus the missed rule, the "kept in" label, an optional link to a "You owe" entry or a loan, colour, icon, notes and `archived_on`. |
| `target_deposits` | One row per period acted on: paid (`amount_paise` at least the planned amount), part paid, `missed` or `skipped`, keeping `planned_paise` as it was when recorded. Its id is `<target id>#<seq>`, so two devices recording the same period merge into one row. Extra deposits have `seq` NULL, a UUID and an optional `source`. |
| `target_pauses` | `paused_on` and `resumed_on` (NULL while paused). |
| `target_payouts` | Money sent to the linked debt, with the id of the due payment or EMI payment it created. |

Paused, completed and active are worked out, never stored.

**How a schedule is made.** The schedule is never stored. `src/lib/engine/targets` (pure TypeScript) works it out from the plan and the rows above:

1. The target type's strategy turns the plan into one amount per period (`planAmounts`). Goal first takes the remainder on the last deposit, so the total is exact.
2. Period dates: weekly adds 7 days; monthly keeps the start day and clamps to the month's end (a 31st start gives 28/29 Feb and 30 Apr).
3. Pauses move every period dated on or after the pause by its length in days, up to today while still paused.
4. `buildSchedule` walks the periods in order. A recorded period keeps its stored planned amount. A missed period's amount goes to the next later period (carry), is shared to the paisa among all later periods (spread), or is dropped (skip). A later period recorded before the miss takes no part; one recorded after already holds its share. A skipped period is always dropped.
5. `summarizeTarget` adds up saved (period deposits and extras), the plan to date, "behind by", the streak, the projected date and what a linked debt still needs (`clearsBy`).

A period past its date with nothing recorded shows as overdue, never as missed. The user marks it missed or skipped.

**Adding a target type.** Add the kind to `TargetKind` (`src/types/targets.ts`) and to the `kind` CHECK in a new migration. Then add an entry to `TARGET_STRATEGIES` (`src/lib/engine/targets/plan.ts`): a label, a line on how it works, an example, which way the step may go, and `amounts(plan) => number[]`. The type picker, validation, preview and schedule pick it up from there. Add unit tests for its amounts in `tests/unit/engine/targets.test.ts`.

## Project layout

```
public/
  icons/                 app icons for the home screen and install prompt
  sw.js                  service worker (stays at the root so it controls the whole site;
                         its file list and version are filled in after each build)
src/
  app/                   routes (Next.js App Router)
    (tabs)/              the main pages: Dashboard (/), loans, calendar, payments, more,
                         settings. The group name is not in the URL. Phones show the first
                         five as bottom tabs; More lists every other section and Settings
                         (the list is in components/layout/nav.ts, shared with the sidebar).
    loan/  payment/  prepayment/   record pages and their forms (new, edit, close, …)
    add/  reports/  simulator/
    layout.tsx  not-found.tsx  globals.css  manifest.ts  icon.png  apple-icon.png
  features/              one folder per business feature
    loans/               components/ hooks/ services/ schemas/
    payments/            components/ services/ schemas/
    prepayments/         components/ services/ schemas/
    reports/             utils/ (CSV and PDF builders)
    settings/            services/ (settings, backup and restore)
    sync/                components/ hooks/ services/ utils/ (Drive sync and merge)
    targets/             components/ hooks/ services/ schemas/ utils/ (savings targets)
  components/
    ui/                  design system: theme tokens, icons, buttons, fields, cards, dialog
    layout/              app frame: App (boot), Shell (sidebar, tab bar), Page (header), Boot
  lib/                   building blocks with no UI
    engine/              loan calculations: pure TypeScript, no React or database
    db/                  SQLite (sql.js) in IndexedDB: client, migrations, queries/
    google/              Google sign-in and the Drive file API
    pwa/                 service worker registration and the install prompt
    files.ts             download, share, print and open files
    serviceContext.ts    what every service gets: db, clock, id generator; ServiceError
  hooks/                 app-wide hooks: useAppStore (loan state cache), useNav, useExport
  config/routes.ts       every in-app URL
  types/                 domain types (Loan, facts, snapshot, …)
  utils/                 format, parse, uuid, shared validation fields
tests/
  unit/                  engine and pure helpers
  integration/           services, sync and storage against a real SQLite database
  fixtures/              loan builders and the test database
scripts/
  postbuild.mjs          finishes the static export after `next build`
  preview.mjs            serves the build locally
```

Every write goes page → feature service (validate → one transaction → replay → persist → activity log) → `lib/db`. Pages never run SQL; they read loan state from `useAppStore`.

Imports across folders use the `@/` alias (`@/features/loans/services/loanService`); files inside one feature import each other relatively.

Pages that need an ID take it as a query parameter (`/loan/?id=…`), because a static export has no server to render dynamic paths.

## Scripts

```bash
npm install
npm run dev         # dev server at http://localhost:3000
npm test            # engine, service (in-memory SQLite) and sync tests (Vitest)
npm run typecheck   # tsc --noEmit (strict)
npm run lint        # ESLint (Next.js rules)
npm run check       # all three
npm run build       # static site in out/
npm run preview     # serve out/ at http://localhost:3000 (add -- --lan to open it from a phone)
```

`TEST_DB=sqljs npm test` runs the database tests on sql.js, the engine the app itself uses.

## Configuration

| Variable | Where | What |
| --- | --- | --- |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | `.env.local`, or the `GOOGLE_WEB_CLIENT_ID` Actions variable for deploys | Google OAuth web client ID. Without it the app works but Drive sync is off. |
| `PAYOFF_BASE_PATH` | build time | Sub-path the site is served from, e.g. `/Payoff` on GitHub Pages. Empty for a domain root. |
