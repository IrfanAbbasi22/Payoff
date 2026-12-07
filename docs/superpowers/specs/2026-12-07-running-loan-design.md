# Add a loan that's already running

Approved on 7 December 2026 ("Yes, add the already running loan option"). Small change: short design.

## Why

The add-loan form assumes every figure is from day one. Lender apps show the original amount and tenure but the current EMI, which part-payments may have lowered. Mixing the two gives a different EMI, tenure and amount. Example, Navi: ₹90,000, 29.96%, 15 months, EMI now ₹3,640. Payoff expects ₹7,267, says 39 months, and refuses to save. Navi's current position checks out exactly in Payoff's engine: ₹28,085.39 owed after the 4 Dec 2026 EMI, then 8 × ₹3,640 and a last EMI of ₹2,475 on 4 Sep 2027.

## Goals

- Add a loan part-way through, entering only what the lender's app shows today, and get the lender's remaining schedule to the rupee.
- Keep EMI numbering and progress the same as the lender's ("EMI 7", "6 of 15 paid").

Non-goals: rebuilding past EMIs or past part-payments; flat-rate running loans (enter those from the start).

## Approaches

1. **Start the loan's record at the last EMI (chosen).** Store the balance owed after the last EMI as the principal, the previous EMI date as the start, the next EMI date as the first EMI, EMIs left as the tenure, and the current EMI. The engine needs no new rules. A new column records how many EMIs were paid before, used for numbering and progress.
2. Store the original terms plus a balance correction and an EMI change on the last EMI date, with made-up payments for the earlier EMIs. Rejected: invented payments distort interest paid and totals, and the correction would still set the EMI to ₹3,523, not Navi's ₹3,640.
3. Ask for the amount owed today. Rejected as the main input: lenders define it differently. Navi's ₹28,162 includes interest since the last EMI and would push the last EMI to about ₹2,571. The last EMI in the lender's EMI calendar pins it exactly.

## Design

**Form.** At the top of the add-loan form: "From the first EMI" or "Already running". The already-running mode asks for:

- interest rate
- current EMI
- next EMI date
- EMIs paid so far and total EMIs, as the lender shows them ("6 out of 15")
- last EMI amount (optional, defaults to the EMI; the hint points to the lender's EMI calendar)
- original loan amount (optional, reference only)

A live summary shows Payoff's result, for example "Payoff's schedule: 8 EMIs of ₹3,640, then ₹2,475 on 4 Sep 2027. Principal owed after your last EMI: ₹28,085", so it can be checked against the lender's app. Running mode is reducing-balance only.

**Derivation** (engine, pure): with r the monthly rate, n the EMIs left, E the EMI and L the last EMI, the principal is the sum of E/(1+r)^k for k = 1 to n−1, plus L/(1+r)^n. The start date is the next EMI date minus one month, clamped to the EMI day.

**Storage.** Migration v3 adds `loans.prior_emis INTEGER` (NULL means the loan was entered from the start). Original amount defaults to the derived principal when left blank. Sync is column-agnostic; the schema version bump makes older apps refuse newer data, as designed.

**Engine.**

- `LoanTerms.priorEmis` is optional.
- `ScheduleRow.number = seq + priorEmis` is the lender's EMI number. `seq` stays the internal key for payments.
- `LoanSnapshot.priorEmis` is added.
- The EMI-versus-terms mismatch warning is skipped for running loans: their EMI is the lender's, and the principal was derived from it.

**Display.**

- EMI labels use `row.number`: EMI items, the payment form, the schedule, reports and payment messages.
- "X of Y EMIs paid" counts include earlier EMIs.
- The EMI strip shows earlier EMIs as paid cells.
- The loan page shows "Tracking from" instead of "Start date", and hides the original amount when it wasn't given.

**Edit.** Editing a running loan reopens the same mode. The last EMI is filled in from the stored terms' schedule.

## Left to the builder

Copy wording within the app's sentence-case style; test fixtures.
