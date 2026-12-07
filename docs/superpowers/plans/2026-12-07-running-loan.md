# Already-running loan implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a loan be added part-way through, from what the lender's app shows today, and reproduce the lender's remaining schedule to the rupee.

**Architecture:** The loan's record starts at the last EMI. The principal is derived from the EMI, the EMIs left and the last EMI amount. A new `prior_emis` column keeps the lender's EMI numbering and progress counts. The engine's amortization rules don't change; rows gain a display `number`.

**Tech Stack:** Next.js static export, TypeScript, sql.js, zod, react-hook-form, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-running-loan-design.md`

## Global Constraints

- Money is integer paise, rates are basis points, dates are `YYYY-MM-DD`.
- Schema changes are a new migration in `src/lib/db/migrations.ts` (version 3); never edit a shipped one.
- Labels are in sentence case, with no "A · B" meta strings.
- Running mode is reducing-balance only.
- No commits unless the user asks.

## Review Focus

- Last EMI left blank: the last EMI defaults to the EMI, and the schedule is n equal EMIs (the last absorbs rounding).
- EMIs paid ≥ total EMIs: a validation error on the total, with no save.
- Next EMI date on the 31st (EMI day clamps): the start date is one month earlier, clamped, and it is before the first EMI.
- Editing a running loan: the form reopens in running mode with the same figures, and saving unchanged values changes nothing.
- Existing loans after migration: `prior_emis` is NULL, and numbering, counts and the mismatch warning are unchanged.

---

### Task 1: Engine support

**Files:**
- Modify: `src/lib/engine/emi.ts`, `src/lib/engine/snapshot.ts`, `src/types/domain.ts`
- Test: `tests/unit/engine/running.test.ts`

**Interfaces:**
- Produces: `runningLoanPrincipal(rate: BasisPoints | number, emi: number, remaining: number, lastEmi: number): Paise`
- Produces: `LoanTerms.priorEmis?: number | null`, `ScheduleRow.number: number` (= seq + priorEmis), `LoanSnapshot.priorEmis: number`

- [ ] Test `navi running loan matches the lender`:
  - Running `runningLoanPrincipal(2996, 364000, 9, 247500)` gives `2808539`.
  - `replayLoan` of terms {principal 2808539, 2996, reducing, tenure 9, EMI 364000, emiDay 4, start 2026-12-04, first EMI 2027-01-04, priorEmis 6} as of 2026-12-07 gives:
    - 9 rows; rows 1–8 have EMI 364000
    - last row due 2027-09-04 with EMI 247500 ± 1
    - row numbers 7..15
    - `snapshot.priorEmis` 6
    - no `EMI_TERMS_MISMATCH` warning
- [ ] Test `equal EMIs when last EMI is the EMI`: with `runningLoanPrincipal(1800, 500000, 12, 500000)`, the schedule has 12 rows, and the last EMI is within ₹1 of ₹5,000.
- [ ] Test `zero rate`: `runningLoanPrincipal(0, 100000, 3, 50000)` is `250000`.
- [ ] Test `regular loans unchanged`: the `terms()` fixture's rows have `number === seq`, `priorEmis` 0, and a mismatch is still flagged when the EMI is off.
- [ ] Run `npx vitest run tests/unit/engine/running.test.ts`. It should fail.
- [ ] Implement. The principal is the sum of E/(1+r)^k for k = 1 to n−1, plus L/(1+r)^n, rounded to paise. `toScheduleRow` adds `number`. `replayLoan` skips the terms check when `terms.priorEmis != null`.
- [ ] Run the test file and the existing engine tests. They should pass.

### Task 2: Storage and service

**Files:**
- Modify: `src/lib/db/migrations.ts`, `src/lib/db/queries/loans.ts`, `src/features/loans/schemas/loanSchemas.ts`, `src/features/loans/services/loanService.ts`
- Test: `tests/integration/running-loan.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces: `Loan.priorEmis: number | null`, `LoanInput.priorEmis: number | null`. `createLoan` and `updateLoan` persist it.

- [ ] Test `creates a running loan`: `createLoan` with the Navi input (principal 2808539, originalAmount 9000000, tenure 9, priorEmis 6, start 2026-12-04, first EMI 2027-01-04, clock 2026-12-07) gives:
  - `getLoanState`: outstanding 2808539, `loan.priorEmis` 6, rows numbered 7..15
  - an activity summary that mentions "6 of 15 EMIs already paid"
- [ ] Test `validation`: `priorEmis` −1 is rejected, and `priorEmis` + tenure > 480 is rejected.
- [ ] Test `regular loans keep null`: a loan created without `priorEmis` reads back as `null`.
- [ ] Test `sync carries prior_emis`: `readLocalSyncData` on the running loan has `prior_emis: 6`, and it survives `applySyncData` into a fresh database.
- [ ] Run `npx vitest run tests/integration/running-loan.test.ts`. It should fail.
- [ ] Implement:
  - migration v3 `running_loans`: `ALTER TABLE loans ADD COLUMN prior_emis INTEGER CHECK (prior_emis IS NULL OR prior_emis BETWEEN 0 AND 479);`
  - repo insert, update and read
  - schema field `priorEmis: z.number().int().min(0).max(479).nullable()`, with a refine that `(priorEmis ?? 0) + tenureMonths <= 480`
  - the service passes it through
  - running-loan creation summary: "Added part-way: ₹X left at R% with N EMIs to go, P of T EMIs already paid"
- [ ] Run all integration tests. They should pass, including the existing sqljs and sync tests.

### Task 3: Form mode

**Files:**
- Modify: `src/features/loans/schemas/loanSchemas.ts`, `src/features/loans/components/LoanForm.tsx`
- Test: `tests/unit/loan-form.test.ts`

**Interfaces:**
- Consumes: `runningLoanPrincipal`, `addMonthsClamped`.
- Produces: `LoanFormValues` gains `mode: 'new' | 'running'`, `priorEmis: string` and `lastEmi: string`. `loanFormToInput` handles both modes. `loanToForm(loan, lastEmi?)` reopens running loans.

- [ ] Test `running form to input`: the form values below produce an input with:
  - `principal` 2808539, `originalAmount` 9000000
  - `tenureMonths` 9, `priorEmis` 6
  - `startDate` 2026-12-04, `firstEmiDate` 2027-01-04, `emiDay` 4
  - `interestType` 'reducing', `brokenPeriod` 'none'

  The form values are: mode running, annualRate '29.96', emi '3640', firstEmiDate 2027-01-04, emiDay '4', tenureMonths '15', priorEmis '6', lastEmi '2475', originalAmount '90000', principal ''.
- [ ] Test `blank optional fields`: when `lastEmi` and `originalAmount` are blank, the last EMI defaults to the EMI and the original amount equals the derived principal.
- [ ] Test `form validation`: in running mode, `priorEmis` ≥ `tenureMonths` gives an error on `tenureMonths`, and a blank principal is accepted. In new mode, a blank principal is still an error.
- [ ] Test `month-end next EMI`: a first EMI of 2027-03-31 with emiDay 31 gives a start of 2027-02-28.
- [ ] Run the tests. They should fail.
- [ ] Implement the form schema (`superRefine` per mode) and the conversion.
- [ ] Add the UI:
  - a `ChipSelect` labelled "Adding this loan" with "From the first EMI" / "Already running", shown when creating, or locked to the loan's mode when editing
  - running-mode fields: rate, current EMI, next EMI date, EMI day, "EMIs paid so far", "Total EMIs", "Last EMI amount (optional)", "Original loan amount (optional)"
  - a live summary callout
  - the edit page passes the last EMI from the snapshot's final row
- [ ] Run the tests. They should pass.

### Task 4: Display

**Files:**
- Modify:
  - `src/components/ui/display.tsx` (EmiStrip `prior?: number`)
  - `src/features/loans/components/InstallmentItem.tsx`
  - `src/features/loans/components/LoanCard.tsx`
  - `src/features/payments/components/PaymentForm.tsx`
  - `src/features/payments/services/paymentService.ts`
  - `src/features/reports/utils/reports.ts`
  - `src/app/loan/page.tsx`, `src/app/loan/schedule/page.tsx`, `src/app/(tabs)/page.tsx`

- [ ] Use `row.number` wherever an EMI number is shown or written into a message or activity summary. `seq` stays as the key and URL parameter.
- [ ] Make the "X of Y EMIs paid" counts add `snapshot.priorEmis` to both numbers. EmiStrip renders `prior` paid cells first.
- [ ] On the loan page, show "Tracking from" instead of "Start date" when `loan.priorEmis !== null`, and show "Original loan amount" only when `priorEmis === null || originalAmount !== principal`.
- [ ] Extend the Task 2 integration test: recording a payment on seq 1 of the running loan logs "EMI #7 paid".
- [ ] Run `npm run check` (typecheck, lint, all tests) and `npm run build`. Both should succeed.
- [ ] Check in the browser: add the Navi loan in running mode on the dev server and confirm the summary, loan page and schedule match the lender.
