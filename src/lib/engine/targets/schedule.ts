import type { ISODate } from '@/types/domain';
import type {
  MissedRule,
  Target,
  TargetDeposit,
  TargetPause,
  TargetPayout,
  TargetPeriod,
  TargetPlan,
  TargetStatus,
  TargetSummary,
  TargetsTotals,
} from '@/types/targets';
import { addDays, daysBetween } from '../dates';
import { periodDate, planAmounts } from './plan';

export interface ScheduleInput {
  plan: TargetPlan;
  missedRule: MissedRule;
  /** This target's deposits, in any order. Extras are ignored here. */
  deposits: readonly TargetDeposit[];
  pauses: readonly TargetPause[];
  asOf: ISODate;
}

/** Split `amount` over `n` shares to the paisa; the last share takes the remainder. */
function split(amount: number, n: number): number[] {
  const each = Math.floor(amount / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? amount - each * (n - 1) : each));
}

/**
 * Period dates after pauses. Each pause moves every period dated on or after
 * it by its length in days; a pause still running counts up to `asOf`, so
 * nothing falls due while paused.
 */
export function pausedDates(dates: readonly ISODate[], pauses: readonly TargetPause[], asOf: ISODate): ISODate[] {
  const out = [...dates];
  const sorted = [...pauses].sort((a, b) => (a.pausedOn < b.pausedOn ? -1 : a.pausedOn > b.pausedOn ? 1 : 0));
  for (const p of sorted) {
    const end = p.resumedOn ?? (asOf > p.pausedOn ? asOf : p.pausedOn);
    const shift = Math.max(0, daysBetween(p.pausedOn, end));
    if (shift === 0) continue;
    for (let i = 0; i < out.length; i++) if (out[i]! >= p.pausedOn) out[i] = addDays(out[i]!, shift);
  }
  return out;
}

/**
 * Every period of a target, worked out from the plan and what was recorded.
 *
 * A recorded period keeps the planned amount it had when recorded. A missed
 * period's amount, in sequence order, goes to the next later period (carry),
 * is shared among all later periods (spread), or is dropped (skip); a later
 * period recorded before the miss takes no part. A skipped period is always
 * dropped.
 */
export function buildSchedule({ plan, missedRule, deposits, pauses, asOf }: ScheduleInput): TargetPeriod[] {
  const base = planAmounts(plan);
  const n = base.length;
  const facts = new Map<number, TargetDeposit>();
  for (const d of deposits) if (d.seq !== null && d.kind !== 'extra' && d.seq >= 1 && d.seq <= n) facts.set(d.seq, d);
  const dates = pausedDates(
    base.map((_, i) => periodDate(plan.startDate, plan.frequency, i + 1)),
    pauses,
    asOf,
  );

  const extra = new Array<number>(n).fill(0);
  const periods: TargetPeriod[] = [];
  let plannedRunning = 0;
  let actualRunning = 0;
  for (let i = 0; i < n; i++) {
    const seq = i + 1;
    const fact = facts.get(seq);
    const planned = fact?.planned ?? base[i]! + extra[i]!;
    if (fact?.kind === 'missed' && missedRule !== 'skip' && planned > 0) {
      // Later periods that take a share: those not recorded yet, and those recorded at or after the miss (their
      // stored planned amount already includes the share). A period recorded before the miss can't take any.
      const open: number[] = [];
      for (let j = i + 1; j < n; j++) {
        const later = facts.get(j + 1);
        if (!later || later.updatedAt >= fact.updatedAt) open.push(j);
      }
      if (open.length > 0) {
        if (missedRule === 'carry') extra[open[0]!]! += planned;
        else split(planned, open.length).forEach((share, k) => (extra[open[k]!]! += share));
      }
    }
    const actual = fact?.kind === 'period' ? fact.amount : 0;
    const status: TargetPeriod['status'] = !fact
      ? 'pending'
      : fact.kind === 'missed'
        ? 'missed'
        : fact.kind === 'skipped'
          ? 'skipped'
          : actual >= planned
            ? 'paid'
            : 'partial';
    if (status !== 'missed' && status !== 'skipped') plannedRunning += planned;
    actualRunning += actual;
    periods.push({
      seq,
      dueDate: dates[i]!,
      planned,
      actual,
      paidOn: fact?.kind === 'period' ? fact.paidOn : null,
      status,
      pastDue: status === 'pending' && dates[i]! < asOf,
      plannedRunning,
      actualRunning,
    });
  }
  return periods;
}

/** Consecutive fully paid periods, back from the latest one due (one due today and still open doesn't break it). */
export function streakOf(periods: readonly TargetPeriod[], asOf: ISODate): number {
  const relevant = periods.filter((p) => p.dueDate <= asOf || p.status !== 'pending');
  while (relevant.length > 0) {
    const last = relevant[relevant.length - 1]!;
    if (last.status === 'pending' && last.dueDate === asOf) relevant.pop();
    else break;
  }
  let streak = 0;
  for (let i = relevant.length - 1; i >= 0 && relevant[i]!.status === 'paid'; i--) streak++;
  return streak;
}

/**
 * The date by which `have` plus the periods not yet recorded, in date order,
 * reach `need`. `have` already covering it gives `asOf`; never reaching it gives null.
 */
export function reachDate(periods: readonly TargetPeriod[], have: number, need: number, asOf: ISODate): ISODate | null {
  if (have >= need) return asOf;
  let sum = have;
  for (const p of [...periods].filter((x) => x.status === 'pending').sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.seq - b.seq))) {
    sum += p.planned;
    if (sum >= need) return p.dueDate;
  }
  return null;
}

const byNewest = <T extends { paidOn: ISODate; createdAt: string }>(a: T, b: T) =>
  a.paidOn < b.paidOn ? 1 : a.paidOn > b.paidOn ? -1 : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;

export function summarizeTarget(
  target: Target,
  deposits: readonly TargetDeposit[],
  pauses: readonly TargetPause[],
  payouts: readonly TargetPayout[],
  asOf: ISODate,
): TargetSummary {
  const periods = buildSchedule({ plan: target, missedRule: target.missedRule, deposits, pauses, asOf });
  const extras = deposits.filter((d) => d.kind === 'extra').sort(byNewest);
  const sortedPayouts = [...payouts].sort(byNewest);
  const total = target.goalTotal ?? planAmounts(target).reduce((s, a) => s + a, 0);
  const saved = periods.reduce((s, p) => s + p.actual, 0) + extras.reduce((s, d) => s + d.amount, 0);
  const paidOut = sortedPayouts.reduce((s, p) => s + p.amount, 0);
  const plannedToDate = periods.reduce((s, p) => s + (p.dueDate <= asOf && p.status !== 'missed' && p.status !== 'skipped' ? p.planned : 0), 0);
  const open = pauses.find((p) => p.resumedOn === null) ?? null;
  const next = periods.find((p) => p.status === 'pending') ?? null;
  let status: TargetStatus = 'active';
  if (target.archivedOn) status = 'archived';
  else if (open) status = 'paused';
  else if (!next) status = 'completed';
  const projectedDate =
    saved >= total
      ? ([...periods.map((p) => p.paidOn), ...extras.map((e) => e.paidOn)].filter((d): d is ISODate => d !== null).sort().pop() ?? asOf)
      : reachDate(periods, saved, total, asOf);
  const reachable = saved + periods.filter((p) => p.status === 'pending').reduce((s, p) => s + p.planned, 0);
  return {
    target,
    periods,
    extras,
    payouts: sortedPayouts,
    pauses: [...pauses],
    status,
    pausedSince: open?.pausedOn ?? null,
    total,
    saved,
    paidOut,
    available: saved - paidOut,
    plannedToDate,
    behind: Math.max(0, plannedToDate - saved),
    progress: total > 0 ? Math.min(1, saved / total) : 0,
    paidCount: periods.filter((p) => p.status === 'paid').length,
    count: periods.length,
    streak: streakOf(periods, asOf),
    next,
    endDate: periods[periods.length - 1]?.dueDate ?? target.startDate,
    projectedDate,
    shortBy: Math.max(0, total - reachable),
  };
}

/** When the target's money (what's available now, then the deposits to come) covers `amountLeft` of a debt. */
export function clearsBy(s: TargetSummary, amountLeft: number, asOf: ISODate): ISODate | null {
  if (amountLeft <= 0) return null;
  return reachDate(s.periods, s.available, amountLeft, asOf);
}

const rank: Record<TargetStatus, number> = { active: 0, paused: 0, completed: 1, archived: 2 };

export function summarizeTargets(
  targets: readonly Target[],
  deposits: readonly TargetDeposit[],
  pauses: readonly TargetPause[],
  payouts: readonly TargetPayout[],
  asOf: ISODate,
): { items: TargetSummary[]; totals: TargetsTotals } {
  const group = <T extends { targetId: string }>(rows: readonly T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.targetId, [...(map.get(r.targetId) ?? []), r]);
    return (id: string) => map.get(id) ?? [];
  };
  const dep = group(deposits);
  const pau = group(pauses);
  const pay = group(payouts);
  const items = targets
    .map((t) => summarizeTarget(t, dep(t.id), pau(t.id), pay(t.id), asOf))
    .sort((a, b) => rank[a.status] - rank[b.status] || Number(b.behind > 0) - Number(a.behind > 0));
  const counted = items.filter((s) => s.status !== 'archived');
  const saved = counted.reduce((s, x) => s + x.saved, 0);
  const total = counted.reduce((s, x) => s + x.total, 0);
  return {
    items,
    totals: {
      saved,
      total,
      behind: counted.reduce((s, x) => s + x.behind, 0),
      progress: total > 0 ? Math.min(1, saved / total) : 0,
      activeCount: items.filter((s) => s.status === 'active' || s.status === 'paused').length,
    },
  };
}
