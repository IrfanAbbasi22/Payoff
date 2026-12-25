# Feature requests

Requested on 7 December 2026. Each feature has the request as it was described, then notes and open questions from reviewing it against the app.

| # | Feature | Status |
| --- | --- | --- |
| 1 | Money kept in different places | **Built** as Savings (design: `superpowers/specs/2026-12-07-savings-design.md`) |
| 2 | Things bought for others, paid back in instalments | **Built** in Dues (design: `superpowers/specs/2026-12-07-dues-design.md`) |
| 3 | Money lent from more than one source | **Built** in Dues, plus money you owe in one go |
| 4 | Boutique cash book | **Built** (design: `superpowers/specs/2026-12-07-cashbook-design.md`) |
| 5 | Loan calculation errors | **Fixed** with the "Already running" loan option (design: `superpowers/specs/2026-12-07-running-loan-design.md`) |
| 6 | Credit cards: limit, outstanding and available | **Built** (design: `superpowers/specs/2026-12-08-credit-cards-design.md`) |
| 7 | Sticky notes, like Microsoft Sticky Notes, with optional titles | **Built** (designs: `superpowers/specs/2026-12-13-sticky-notes-design.md`, `superpowers/specs/2026-12-13-sticky-note-titles-design.md`) |
| 8 | Savings targets: step-up, flat, goal-first and step-down deposit plans | **Built** (design: `superpowers/specs/2026-12-25-savings-targets-design.md`) |

## 1. Money kept in different places

**As described:** Dad lent me some money to keep safe. I put ₹5,000 cash in the locker and ₹15,000 in my wallet. The app should show the total I've saved across the different places.

**What it needs to do:**

- Add places where money is kept (locker, wallet, and so on) with the amount in each.
- Show the total across all places.

**Notes:**

- Some of this money is Dad's. The app may need to record whose money it is, because feature 3 also takes money "from Dad".

## 2. Things I bought for others, paid back in instalments

**As described:** I bought something for someone else, like a mobile phone, and they pay me back. It works like an EMI, but I'm the one receiving it. For each amount I get back, I want to note where I spent or saved that money.

**What it needs to do:**

- Record the item, the person and the amount they owe me.
- Track instalments received, like EMIs in reverse.
- For each amount received, keep a note of where the money went (spent or saved).

## 3. Money I lent to someone, from more than one source

**As described:** I gave money to someone in need. I arranged it as ₹35,000 from Dad and ₹15,000 from me (₹50,000 in total), with a return date. I need to be able to change the return date the person gave me.

**What it needs to do:**

- Record the person, the total amount and the return date.
- Record where the money came from: several sources, each with its own amount (Dad ₹35,000, me ₹15,000).
- Let me change the return date later.

**Notes:**

- Features 2 and 3 could be one feature, "money others owe me", with two ways of paying back: in instalments (feature 2) or in one go by a return date (feature 3).

## 4. Boutique cash book (Paradise Boutique)

**As described:** My father's boutique, Paradise Boutique, receives payments every day. I want to create the business, then record payments by date and record expenses. It should show the total available amount. I want to be able to have several cycles in a month.

**What it needs to do:**

- Create a business.
- Within a business, create cycles (periods). There can be several in a month.
- In each cycle, record income by date and expenses with a label.
- Show total income, total expenses and the available balance for each cycle.

### Example: cycle 1, 21 to 30 November (counted 23 November, 10 PM)

| Income | Amount |
| --- | ---: |
| Previous balance | ₹3,203 |
| 21 November | ₹3,975 |
| 21 November | ₹2,000 |
| 22 November | ₹2,400 |
| 23 November | ₹423 |
| **Total** | **₹12,001** |

| Expense | Amount |
| --- | ---: |
| Other | ₹264 |
| CC bill | ₹7,100 |
| Nihari | ₹130 |
| Cash save (23 Nov 2026) | ₹5,000 |
| **Total** | **₹12,494** |

Available balance: **−₹493**. The handwritten note says −₹507, but ₹12,001 − ₹12,494 = −₹493. This kind of slip is what the app should prevent.

### Example: cycle 2, 24 to 30 November (counted 30 November, 7 PM)

| Income | Amount |
| --- | ---: |
| 24 November | ₹7,300 |
| 25 November | ₹4,550 |
| 26 November | ₹1,600 |
| 28 November | ₹3,926 |
| **Total** | **₹17,376** |

| Expense | Amount |
| --- | ---: |
| Other/charges | ₹320 |
| Food | ₹360 |
| Kalakand | ₹480 |
| Cab | ₹2,185 |
| Previous | ₹600 |
| CC bill | ₹7,200 |
| Mere se wapsi add karne hai (to add back from me) | ₹770 |
| **Total** | **₹11,915** |

Available balance: **₹5,461** (not written in the original note).

**Notes from the examples:**

- A cycle has a planned date range and the moment the cash was counted. Cycle 1 was planned for 21 to 30 November but was counted on 23 November, and cycle 2 started on 24 November.
- The previous cycle's balance carries forward. If it is positive it shows as income ("Previous balance ₹3,203"), and if it is negative it seems to show as an expense ("Previous ₹600").
- Some expenses move money rather than spend it:
  - "Cash save ₹5,000" moves money into savings, which ties to feature 1.
  - "CC bill" pays a credit card, which may be a loan already tracked in Payoff.
  - "Mere se wapsi add karne hai ₹770" is money I owe back to the boutique.

## 5. Loan calculation errors

**As described:** I saw some miscalculations while adding a loan. Screenshots will be shared later. Features 1 to 4 come first.

## Open questions

1. **Linked or separate?** When a friend pays back money (features 2 and 3), or the boutique saves cash (feature 4), should that money go into a place from feature 1 automatically, so the totals update themselves? Or is each section its own notebook that I update by hand?
2. Is Dad's money in feature 1 something I have to return to him (a debt I owe), or money I'm only keeping safe for him?
3. Is the ₹35,000 from Dad in feature 3 taken out of the money kept in feature 1?
4. In cycle 2, is "Previous ₹600" the carry-over from cycle 1? Cycle 1 ended at −₹493.
5. All five bottom tabs (Dashboard, Loans, Calendar, Payments, Settings) are in use, so the navigation has to change to make room for the new sections. **Decided 8 December 2026:** a More tab replaces Settings in the bottom bar. It lists Cash book, Savings, Dues, Credit cards, Reports, the prepayment simulator and Settings.
6. Build order. Suggested: boutique cash book first (the examples define it most clearly), then money others owe me (features 2 and 3), then places (feature 1), then the loan calculation fixes once the screenshots arrive.
