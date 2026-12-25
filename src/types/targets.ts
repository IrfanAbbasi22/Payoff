import type { ISODate } from './domain';

/**
 * Savings targets: a plan of deposits (weekly or monthly, stepping up, flat,
 * stepping down, or worked back from a goal), and what was actually saved.
 * The schedule is never stored: it is worked out from the plan and the
 * recorded deposits by src/lib/engine/targets. Money in paise.
 */
export type TargetKind = 'step_up' | 'flat' | 'goal' | 'step_down';
export type TargetFrequency = 'weekly' | 'monthly';
/** What a missed period's amount does: moves to the next period, shares out over the rest, or is dropped. */
export type MissedRule = 'carry' | 'spread' | 'skip';

export const TARGET_ICONS = ['flag', 'wallet', 'calendar', 'card', 'note', 'pin'] as const;
export type TargetIcon = (typeof TARGET_ICONS)[number];

/** The numbers that make the schedule. */
export interface TargetPlan {
  kind: TargetKind;
  frequency: TargetFrequency;
  startDate: ISODate;
  /** Number of deposits. */
  count: number;
  /** The first deposit. */
  startAmount: number;
  /** Added to each deposit after the first; negative for a step-down plan, 0 for flat. */
  step: number;
  /** Goal-first only: the total, met exactly by adjusting the last deposit. */
  goalTotal: number | null;
}

export interface Target extends TargetPlan {
  id: string;
  name: string;
  /** Where the money is kept, as the user calls it ("IDFC RD"). */
  accountLabel: string | null;
  /** The "You owe" entry this saves for. At most one of allocDueId and allocLoanId. */
  allocDueId: string | null;
  allocLoanId: string | null;
  color: string;
  icon: TargetIcon;
  missedRule: MissedRule;
  notes: string | null;
  archivedOn: ISODate | null;
  createdAt: string;
  updatedAt: string;
}

/** 'period': money paid for a scheduled period. 'extra': a one-off deposit. 'missed' and 'skipped' carry no money. */
export type DepositKind = 'period' | 'extra' | 'missed' | 'skipped';

export interface TargetDeposit {
  /** `<target id>#<seq>` for a period, so two devices recording the same period meet in one row. */
  id: string;
  targetId: string;
  /** 1-based period; null for an extra deposit. */
  seq: number | null;
  kind: DepositKind;
  /** The period's planned amount when it was recorded; null for an extra deposit. */
  planned: number | null;
  amount: number;
  paidOn: ISODate;
  /** Extra deposits: where it came from ("Freelance", "Bonus"). */
  source: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TargetPause {
  id: string;
  targetId: string;
  pausedOn: ISODate;
  /** Null while still paused. */
  resumedOn: ISODate | null;
  createdAt: string;
  updatedAt: string;
}

/** Money sent from a target to the debt it saves for, recorded on that debt too. */
export interface TargetPayout {
  id: string;
  targetId: string;
  paidOn: ISODate;
  amount: number;
  dueId: string | null;
  loanId: string | null;
  /** The due payment or EMI payment it created. */
  paymentId: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PeriodStatus = 'paid' | 'partial' | 'missed' | 'skipped' | 'pending';

/** One scheduled deposit, worked out. */
export interface TargetPeriod {
  seq: number;
  dueDate: ISODate;
  planned: number;
  /** Money paid for this period (0 when nothing is recorded). */
  actual: number;
  paidOn: ISODate | null;
  status: PeriodStatus;
  /** Pending and its date has passed: shown as overdue, never assumed missed. */
  pastDue: boolean;
  /** Planned deposits up to and including this one; missed and skipped periods add nothing. */
  plannedRunning: number;
  /** Money paid for periods up to and including this one. */
  actualRunning: number;
}

export type TargetStatus = 'active' | 'paused' | 'completed' | 'archived';

export interface TargetSummary {
  target: Target;
  periods: TargetPeriod[];
  /** Newest first. */
  extras: TargetDeposit[];
  /** Newest first. */
  payouts: TargetPayout[];
  pauses: TargetPause[];
  status: TargetStatus;
  pausedSince: ISODate | null;
  /** The target total: the goal, or the sum of the planned deposits. */
  total: number;
  /** Every deposit: periods and extras. */
  saved: number;
  paidOut: number;
  /** Saved and not yet paid out. */
  available: number;
  /** What the plan expected by today. */
  plannedToDate: number;
  /** How far deposits are behind the plan; 0 when on track. */
  behind: number;
  /** 0..1, saved over the total. */
  progress: number;
  paidCount: number;
  count: number;
  /** Consecutive fully paid periods, back from the latest one due. */
  streak: number;
  /** The first period not yet recorded. */
  next: TargetPeriod | null;
  /** The last period's date, after pauses. */
  endDate: ISODate;
  /** When deposits so far plus the rest of the plan reach the total; null if they never do. */
  projectedDate: ISODate | null;
  /** What the plan leaves short of the total when it can no longer reach it. */
  shortBy: number;
}

export interface TargetsTotals {
  saved: number;
  total: number;
  behind: number;
  progress: number;
  /** Active and paused targets (not completed or archived). */
  activeCount: number;
}

export interface TargetsState {
  targets: Target[];
  deposits: TargetDeposit[];
  pauses: TargetPause[];
  payouts: TargetPayout[];
  /** Open targets first (behind first), then completed, then archived. */
  items: TargetSummary[];
  totals: TargetsTotals;
}
