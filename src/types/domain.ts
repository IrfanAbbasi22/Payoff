/**
 * Shared domain types for Payoff.
 *
 * Money is always integer paise (100 = ₹1), interest rates are integer basis
 * points (1800 = 18.00% p.a.) and financial dates are calendar dates in
 * `YYYY-MM-DD` form. The brands stop rupees/paise or percent/bp mix-ups at
 * compile time; build them with the helpers in `src/lib/engine/money.ts` and
 * `src/lib/engine/dates.ts`.
 */
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type Paise = Brand<number, 'Paise'>;
export type BasisPoints = Brand<number, 'BasisPoints'>;
export type ISODate = Brand<string, 'ISODate'>;
export type LoanId = Brand<string, 'LoanId'>;

export type LoanCategory = 'personal' | 'credit_card' | 'consumer' | 'other';
export type InterestType = 'reducing' | 'flat';
export type LoanStatus = 'active' | 'closed' | 'archived';
export type ClosureKind = 'natural' | 'foreclosure' | 'settlement' | 'manual';
export type PrepayStrategy = 'reduce_emi' | 'reduce_tenure';
export type PaymentMode = 'auto_debit' | 'upi' | 'bank_transfer' | 'cash' | 'other';
export type EmiRounding = 'rupee' | 'paise';
/** How a prepayment or balance correction inside an EMI cycle affects that cycle's interest. */
export type PrepayAccrual = 'daily' | 'next_cycle';
/** Interest for the gap between disbursal and one month before the first EMI. */
export type BrokenPeriod = 'none' | 'added_to_first_emi' | 'paid_upfront';
export type InstallmentStatus = 'paid' | 'partial' | 'pending' | 'overdue';

/** Everything the calculation engine needs to know about a loan's contract. */
export interface LoanTerms {
  principal: Paise;
  annualRate: BasisPoints;
  interestType: InterestType;
  tenureMonths: number;
  emi: Paise;
  /** 1..31, clamped to the last day of shorter months. */
  emiDay: number;
  /** Disbursal date. */
  startDate: ISODate;
  firstEmiDate: ISODate;
  emiRounding: EmiRounding;
  prepayAccrual: PrepayAccrual;
  brokenPeriod: BrokenPeriod;
  /**
   * Set when the loan was added part-way through: EMIs paid before Payoff
   * started tracking it. The stored terms then start at the last paid EMI
   * (principal = balance owed then, tenure = EMIs left), and this offsets EMI
   * numbering so it matches the lender's. Null or absent: tracked from the start.
   */
  priorEmis?: number | null;
}

export interface Loan extends LoanTerms {
  priorEmis: number | null;
  id: LoanId;
  name: string;
  lender: string;
  category: LoanCategory;
  /** Sanctioned amount; may differ from `principal` when fees are deducted at disbursal. */
  originalAmount: Paise;
  status: LoanStatus;
  closedOn: ISODate | null;
  closureKind: ClosureKind | null;
  notes: string | null;
}

// ---------------------------------------------------------------------------
// Facts: append-only records the engine replays. Deleted records are filtered
// out before they reach the engine.
// ---------------------------------------------------------------------------

export interface EmiPayment {
  id: string;
  loanId: LoanId;
  installmentSeq: number;
  paidOn: ISODate;
  amount: Paise;
  /** Late fee, bounce charge etc. Never reduces principal. */
  charges: Paise;
  mode: PaymentMode;
  reference: string | null;
  notes: string | null;
}

export interface Prepayment {
  id: string;
  loanId: LoanId;
  effectiveDate: ISODate;
  amount: Paise;
  /** Foreclosure / part-payment charges incl. GST. Never reduces principal. */
  fee: Paise;
  strategy: PrepayStrategy;
  mode: Exclude<PaymentMode, 'auto_debit'>;
  reference: string | null;
  notes: string | null;
}

export interface BalanceAdjustment {
  id: string;
  loanId: LoanId;
  asOfDate: ISODate;
  /** Outstanding principal confirmed by the lender on `asOfDate`. */
  lenderBalance: Paise;
  /** What to hold constant afterwards: the EMI (tenure flexes) or the end date (EMI flexes). */
  thenKeep: 'emi' | 'end_date';
  source: 'statement' | 'app_screenshot' | 'foreclosure_letter' | 'other';
  reason: string | null;
}

export interface TermsChange {
  id: string;
  loanId: LoanId;
  /** Applies from the first EMI cycle that starts on or after this date. */
  effectiveDate: ISODate;
  newRate: BasisPoints | null;
  newEmi: Paise | null;
  reason: string | null;
}

export interface LoanFacts {
  payments: readonly EmiPayment[];
  prepayments: readonly Prepayment[];
  adjustments: readonly BalanceAdjustment[];
  termsChanges: readonly TermsChange[];
}

// ---------------------------------------------------------------------------
// Engine outputs
// ---------------------------------------------------------------------------

export interface ScheduleRow {
  seq: number;
  /** EMI number as the lender counts it: seq plus EMIs paid before tracking began. Display only; `seq` is the key. */
  number: number;
  dueDate: ISODate;
  /** Balance at the start of the EMI cycle. */
  opening: Paise;
  emi: Paise;
  interest: Paise;
  principal: Paise;
  /** Prepayments that took effect during this cycle. */
  prepaid: Paise;
  /** Net lender balance corrections during this cycle (signed). */
  adjustment: Paise;
  /** opening - prepaid + adjustment - principal */
  closing: Paise;
  /** Sum of EMI payments recorded against this installment. */
  paidAmount: Paise;
  /** emi - paidAmount, floored at zero. */
  dueAmount: Paise;
  status: InstallmentStatus;
  /** Due date has passed and the installment is not fully paid. */
  pastDue: boolean;
  isFinal: boolean;
}

export interface PrepaymentEffect {
  prepaymentId: string;
  /** Installment cycle the prepayment took effect in. */
  seq: number;
  effectiveDate: ISODate;
  /** Amount actually applied (capped at the outstanding balance). */
  applied: Paise;
  principalBefore: Paise;
  principalAfter: Paise;
  emiBefore: Paise;
  emiAfter: Paise;
  /** Installments left counting the cycle it took effect in. */
  remainingBefore: number;
  remainingAfter: number;
  /** Interest saved by this prepayment on top of the ones before it. */
  interestSaved: Paise;
}

export interface AdjustmentEffect {
  adjustmentId: string;
  seq: number;
  /** What the app had calculated just before the correction. */
  calculatedBalance: Paise;
  lenderBalance: Paise;
  delta: Paise;
}

export type EngineWarning =
  | { code: 'EMI_TERMS_MISMATCH'; expectedEmi: Paise; givenEmi: Paise }
  | { code: 'EMI_BELOW_INTEREST'; seq: number }
  | { code: 'PREPAY_EXCEEDS_OUTSTANDING'; prepaymentId: string; excess: Paise }
  | { code: 'FACT_BEFORE_LOAN_START'; id: string }
  | { code: 'FACT_AFTER_LOAN_END'; id: string }
  | { code: 'FLAT_RATE_PREPAY_ESTIMATE' }
  | { code: 'PAYMENT_FOR_UNKNOWN_INSTALLMENT'; paymentId: string; seq: number }
  | { code: 'INSTALLMENT_OVERPAID'; seq: number; excess: Paise }
  | { code: 'SCHEDULE_TOO_LONG'; maxInstallments: number };

export interface LoanTotals {
  /** EMI payments recorded (excluding charges). */
  emiPaid: Paise;
  /** Prepayments applied to principal. */
  prepaid: Paise;
  /** emiPaid + prepaid. */
  repaid: Paise;
  principalRepaid: Paise;
  interestPaid: Paise;
  /** Prepayment fees + payment charges. */
  feesPaid: Paise;
  /** Scheduled interest not yet covered by payments. */
  interestRemaining: Paise;
  /** Interest over the whole projected life of the loan. */
  totalInterest: Paise;
  /** All projected cash toward the loan: EMIs + prepayments + upfront interest. */
  totalPayable: Paise;
  /** Interest the recorded prepayments avoid, vs. the same loan without them. */
  interestSaved: Paise;
}

export interface LoanSnapshot {
  asOf: ISODate;
  outstanding: Paise;
  currentEmi: Paise;
  remainingInstallments: number;
  projectedCloseDate: ISODate | null;
  /** Broken-period interest collected at disbursal (brokenPeriod = 'paid_upfront'). */
  upfrontInterest: Paise;
  /** Latest lender-confirmed balance; values after it are estimates. */
  lastLenderCheckpoint: { date: ISODate; balance: Paise } | null;
  isPaidOff: boolean;
  /** EMIs paid before tracking began (0 for loans tracked from the start). */
  priorEmis: number;
  totals: LoanTotals;
  schedule: ScheduleRow[];
  prepaymentEffects: PrepaymentEffect[];
  adjustmentEffects: AdjustmentEffect[];
  warnings: EngineWarning[];
}

export interface PrepaymentScenario {
  strategy: PrepayStrategy;
  outstandingAfter: Paise;
  emi: Paise;
  remainingInstallments: number;
  closeDate: ISODate | null;
  lastEmi: Paise;
  /** Interest from the prepayment's cycle to the end of the loan. */
  interestRemaining: Paise;
  interestSaved: Paise;
  emiSavedPerMonth: Paise;
  installmentsSaved: number;
}

export interface PrepaymentBaseline {
  outstanding: Paise;
  emi: Paise;
  remainingInstallments: number;
  closeDate: ISODate | null;
  lastEmi: Paise;
  interestRemaining: Paise;
}

export interface PrepaymentImpact {
  before: PrepaymentBaseline;
  reduceEmi: PrepaymentScenario;
  reduceTenure: PrepaymentScenario;
  /** Charges paid on top; they do not reduce principal. */
  fee: Paise;
  /** Interest saved minus fee for each strategy. */
  netBenefit: { reduceEmi: Paise; reduceTenure: Paise };
  warnings: EngineWarning[];
}
