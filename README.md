# Payoff

A personal, offline-first loan and EMI tracker for iOS and Android, built with Expo and TypeScript.

It tracks every active loan, the monthly EMIs, partial payments, prepayments (reduce EMI or reduce tenure), lender balance corrections, and progress toward being debt-free. All data stays on the device in SQLite.

## Status

| Phase | What | State |
| --- | --- | --- |
| 1 | Calculation engine + tests | Done |
| 2 | Foundation: SQLite, services, stores, design system | Done |
| 3 | Loans, dashboard, calendar, EMI payments, details, history | Done |
| 4 | Prepayment flow, simulator, balance corrections, rate changes, closure | In review |
| 5 | Reminders, reports, CSV/PDF export, backup and restore | In review (same PR as phase 4) |
| 6 | Desktop browser version + Google Drive sync, EAS build | In review |
| 7 | Device testing, accessibility | |

## Calculation engine

`src/engine` is pure TypeScript with no React or database imports, so every rule is unit-tested in plain Jest.

- **Money** is integer paise (`₹1 = 100`), rates are basis points (`18% = 1800`). No floating-point rupees are stored.
- **Facts vs projection.** EMI payments, prepayments, lender corrections and terms changes are dated facts. `replayLoan(terms, facts, asOf)` replays them into the schedule, outstanding balance and totals. Facts are never rewritten; the schedule is always re-derived.
- **Reducing balance**: interest = opening × annual% / 12 / 100 per cycle, EMI = P·r·(1+r)^n / ((1+r)^n − 1), zero-rate loans are P / n. The final EMI absorbs rounding.
- **Flat rate**: equal interest on the principal every month. Prepayments re-spread it on the reduced principal and are flagged as estimates.
- **Mid-cycle prepayments and corrections** (accrual `daily`): the cycle's interest is the monthly rate × the day-weighted average balance. With `next_cycle` accrual they take effect from the next EMI cycle.
- **Reduce EMI** keeps the remaining installments and recomputes the EMI. **Reduce tenure** keeps the EMI and recomputes the count.
- **Interest saved** is computed by replaying the loan without the prepayment, attributed to each prepayment in date order so the parts add up.
- **Lender balance correction** resets the balance on its date. It is the latest confirmed figure; everything after it is an estimate.
- **Status** is never inferred as paid from a due date. Paid needs recorded payments covering the EMI; partial payments cover interest first.
- **Dates** are calendar dates (`YYYY-MM-DD`). EMI day 29–31 clamps to month end; broken-period interest uses actual/365 or 366 per day.

## Project layout

```
src/
  app/        Expo Router screens only (tabs: Dashboard, Loans, Calendar, Payments, Settings)
  engine/     pure TypeScript calculations, no React or SQLite
  domain/     shared types and Zod validation
  db/         SQLite migrations, repositories, expo-sqlite adapter (+ node:sqlite adapter for tests)
  services/   every write: validate → one transaction → replay → persist → activity log
  stores/     Zustand cache of derived loan state; screens never write directly
  features/   screen-level components (loan form, payment form, loan card, EMI row)
  ui/         design tokens, light/dark theme, component kit
```

## Running it on your phone

1. Install **Expo Go** from the App Store / Play Store.
2. `npm install` then `npm start`.
3. Scan the QR code (Camera app on iPhone, Expo Go on Android).

## Desktop (browser) and sync

The same app runs in a desktop browser (`npm run web` locally; deployed to GitHub Pages by `.github/workflows/pages.yml`). Phone and browser stay in step through a private file in your own Google Drive. Step-by-step (run locally, go live, iPhone home screen): [docs/setup-guide.md](docs/setup-guide.md). Installed phone builds with sync: [docs/sync-setup.md](docs/sync-setup.md).

EMI reminders are local notifications, so they work in Expo Go without any server. Turn them on under Settings → EMI reminders.

Data lives in `payoff.db` on the device. Nothing is sent anywhere.

## Scripts

```bash
npm install
npm test            # engine, service (in-memory SQLite) and screen tests
npm run typecheck   # tsc --noEmit (strict)
npm run check:deps  # native module versions match Expo SDK 58
npm run check       # all of the above
npm start           # Expo dev server
```
