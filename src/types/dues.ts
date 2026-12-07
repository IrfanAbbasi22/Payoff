import type { ISODate, Paise } from './domain';

/**
 * Dues: informal money owed. 'to_me': someone owes the user (in monthly EMIs,
 * or in one go by a date). 'by_me': the user owes someone, in one go.
 */
export type DueDirection = 'to_me' | 'by_me';
export type DueKind = 'instalments' | 'one_time';

/** Where lent money came from, for reference ("Dady ₹35,000"). */
export interface DueSource {
  name: string;
  amount: Paise;
}

export interface Due {
  id: string;
  direction: DueDirection;
  kind: DueKind;
  personName: string;
  /** What it was for: "Mobile", "Help with hospital bill". */
  title: string;
  /** Date the money was given, the thing bought, or the money borrowed. */
  startedOn: ISODate;
  /** One go: the amount. */
  amount: Paise | null;
  /** One go: the current settle-by date. */
  dueOn: ISODate | null;
  /** Instalments: the monthly EMI. */
  emi: Paise | null;
  /** Instalments: the first EMI still to come (the next one, for a running plan). */
  firstDue: ISODate | null;
  lastDue: ISODate | null;
  /** Instalments added part-way: EMIs received before tracking. */
  priorReceived: number;
  sources: DueSource[];
  /** Closed without being paid in full (forgiven or written off). */
  settledOn: ISODate | null;
  settleNote: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DuePayment {
  id: string;
  dueId: string;
  paidOn: ISODate;
  amount: Paise;
  /** Where the money went, or how it was paid. */
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DueDateChange {
  id: string;
  dueId: string;
  fromDate: ISODate;
  toDate: ISODate;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DueEmi {
  /** As the person counts it: continues after EMIs received before tracking. */
  number: number;
  dueDate: ISODate;
  amount: number;
  paid: number;
  status: 'paid' | 'partial' | 'pending' | 'overdue';
}

/** A due with its figures worked out. Money in paise; never stored. */
export interface DueSummary {
  due: Due;
  /** Newest first. */
  payments: DuePayment[];
  /** Oldest first. */
  changes: DueDateChange[];
  total: number;
  paid: number;
  left: number;
  /** What was left when it was marked settled. */
  forgiven: number;
  status: 'settled' | 'overdue' | 'due_today' | 'upcoming';
  /** Instalments: the first EMI not fully paid. One go: the settle-by date while anything is left. */
  nextDue: { date: ISODate; amount: number } | null;
  /** Days from today to nextDue; negative when overdue. */
  daysLeft: number | null;
  /** Instalments only. */
  schedule: DueEmi[];
  receivedCount: number;
  emiCount: number;
}

export interface DueGroup {
  /** Sum of the open items' totals. */
  total: number;
  /** Sum of what's left on the open items. */
  left: number;
  /** Overdue first, then by next due date. */
  items: DueSummary[];
}

export interface DuesState {
  dues: Due[];
  payments: DuePayment[];
  changes: DueDateChange[];
  summary: { toMe: DueGroup; byMe: DueGroup; settled: DueSummary[] };
}
