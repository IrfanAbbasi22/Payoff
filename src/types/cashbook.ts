import type { ISODate, Paise } from './domain';

/** Cash book for a business: cycles of takings ('in') and expenses ('out'), counted from one cash count to the next. */
export type CashKind = 'in' | 'out';

export interface Business {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface CashCycle {
  id: string;
  businessId: string;
  /** First day of the cycle; with createdAt, the cycle's place in the chain. */
  openedOn: ISODate;
  /** When the cash was counted (ISO timestamp). Null while the cycle is open. */
  closedAt: string | null;
  /** Opening balance set by the user (may be negative or zero). Null: carried from the previous cycle. */
  openingOverride: Paise | null;
  createdAt: string;
  updatedAt: string;
}

export interface CashEntry {
  id: string;
  cycleId: string;
  kind: CashKind;
  entryDate: ISODate;
  amount: Paise;
  /** Required for expenses; takings use the note instead. */
  label: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A cycle with its figures worked out. Money in paise; never stored. */
export interface CycleSummary {
  cycle: CashCycle;
  opening: number;
  /** True when the opening is the previous cycle's available balance (no override). */
  carried: boolean;
  totalIn: number;
  totalOut: number;
  /** opening + totalIn - totalOut */
  available: number;
  /** In date order, then the order they were recorded. */
  entries: CashEntry[];
}

export interface CashbookState {
  business: Business;
  /** In cycle order, oldest first. */
  cycles: CycleSummary[];
  /** The latest cycle: the one new takings and expenses go into. */
  current: CycleSummary;
}
