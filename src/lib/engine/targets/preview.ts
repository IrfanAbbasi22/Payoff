import type { ISODate } from '@/types/domain';
import type { TargetPlan } from '@/types/targets';
import { monthKey } from '../dates';
import { periodDate, planAmounts } from './plan';

export interface MonthTotal {
  /** 'YYYY-MM'. */
  month: string;
  total: number;
}

export interface QuarterRange {
  /** First month of the quarter of the plan, 'YYYY-MM'. */
  from: string;
  to: string;
  /** The smallest and largest month's deposits in it. */
  min: number;
  max: number;
}

export interface PlanPreview {
  total: number;
  first: number;
  last: number;
  count: number;
  endDate: ISODate;
  months: MonthTotal[];
  /** Deposits per month, three months of the plan at a time. */
  quarters: QuarterRange[];
  /** Months whose deposits are more than the cap (empty without a cap). */
  overCap: MonthTotal[];
}

/** What a plan adds up to, for the live preview while it is being set up. Assumes a valid plan. */
export function previewPlan(plan: TargetPlan, monthlyCap: number | null = null): PlanPreview {
  const amounts = planAmounts(plan);
  const byMonth = new Map<string, number>();
  amounts.forEach((a, i) => {
    const key = monthKey(periodDate(plan.startDate, plan.frequency, i + 1));
    byMonth.set(key, (byMonth.get(key) ?? 0) + a);
  });
  const months = [...byMonth.entries()].map(([month, total]) => ({ month, total }));
  const quarters: QuarterRange[] = [];
  for (let i = 0; i < months.length; i += 3) {
    const chunk = months.slice(i, i + 3);
    const totals = chunk.map((m) => m.total);
    quarters.push({ from: chunk[0]!.month, to: chunk[chunk.length - 1]!.month, min: Math.min(...totals), max: Math.max(...totals) });
  }
  return {
    total: amounts.reduce((s, a) => s + a, 0),
    first: amounts[0] ?? 0,
    last: amounts[amounts.length - 1] ?? 0,
    count: amounts.length,
    endDate: periodDate(plan.startDate, plan.frequency, Math.max(1, amounts.length)),
    months,
    quarters,
    overCap: monthlyCap && monthlyCap > 0 ? months.filter((m) => m.total > monthlyCap) : [],
  };
}
