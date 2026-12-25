import type { ISODate } from '@/types/domain';
import type { TargetFrequency, TargetKind, TargetPlan } from '@/types/targets';
import { addDays, addMonthsClamped, daysBetween, isValidISODate, parts } from '../dates';

/** About ten years of weekly deposits. */
export const MAX_TARGET_PERIODS = 520;
/** ₹10 crore, the same ceiling as every other amount in the app. */
export const MAX_TARGET_PAISE = 100_000_000_00;

/**
 * One way of laying out deposits. Each type is a pure function from the plan
 * to the amount of every period, so a new type is one more entry here (and a
 * label in the type picker).
 */
export interface TargetStrategy {
  kind: TargetKind;
  label: string;
  /** One line under the label. */
  about: string;
  example: string;
  /** Which way the step may go: up (≥ 0), down (≤ 0), none (always 0) or any (worked out). */
  step: 'up' | 'down' | 'none' | 'any';
  amounts: (plan: TargetPlan) => number[];
}

/** start, start + step, start + 2·step, … */
function linear(plan: TargetPlan): number[] {
  return Array.from({ length: plan.count }, (_, i) => plan.startAmount + plan.step * i);
}

export const TARGET_STRATEGIES: Record<TargetKind, TargetStrategy> = {
  step_up: {
    kind: 'step_up',
    label: 'Step up',
    about: 'Start small and add the same amount every week or month.',
    example: '₹50, then ₹100, ₹150… for 52 weeks makes ₹68,900',
    step: 'up',
    amounts: linear,
  },
  flat: {
    kind: 'flat',
    label: 'Flat',
    about: 'The same amount every week or month.',
    example: '₹2,000 a month for 12 months makes ₹24,000',
    step: 'none',
    amounts: linear,
  },
  goal: {
    kind: 'goal',
    label: 'Goal first',
    about: 'Enter the total and the deadline; Payoff works out the deposits.',
    example: '₹1,00,000 in 12 months is ₹8,334 a month',
    step: 'any',
    // The last deposit takes what is left, so the total is exact.
    amounts: (plan) => {
      const list = linear(plan);
      if (plan.goalTotal !== null && list.length > 0) {
        const before = list.slice(0, -1).reduce((s, a) => s + a, 0);
        list[list.length - 1] = plan.goalTotal - before;
      }
      return list;
    },
  },
  step_down: {
    kind: 'step_down',
    label: 'Step down',
    about: 'Start high while it is easy, and save a little less each time.',
    example: '₹10,000, then ₹9,500, ₹9,000… for 12 months',
    step: 'down',
    amounts: linear,
  },
};

export const TARGET_KINDS = Object.keys(TARGET_STRATEGIES) as TargetKind[];

export function planAmounts(plan: TargetPlan): number[] {
  return TARGET_STRATEGIES[plan.kind].amounts(plan);
}

export function planTotal(plan: TargetPlan): number {
  return planAmounts(plan).reduce((s, a) => s + a, 0);
}

/**
 * Date of period `seq` (1-based), before any pause. Weekly adds 7 days;
 * monthly keeps the start day, so a 31st start falls on the 30th or 28th/29th
 * in shorter months and returns to the 31st after.
 */
export function periodDate(startDate: ISODate, frequency: TargetFrequency, seq: number): ISODate {
  if (frequency === 'weekly') return addDays(startDate, 7 * (seq - 1));
  return addMonthsClamped(startDate, seq - 1, parts(startDate).d);
}

/**
 * Number of periods from the start to an end date, both included: the last
 * deposit falls on or before the end date. 0 when the end is before the start.
 */
export function countUntil(startDate: ISODate, frequency: TargetFrequency, endDate: ISODate): number {
  if (endDate < startDate) return 0;
  if (frequency === 'weekly') return Math.floor(daysBetween(startDate, endDate) / 7) + 1;
  const s = parts(startDate);
  const e = parts(endDate);
  let count = (e.y - s.y) * 12 + (e.m - s.m) + 1;
  if (periodDate(startDate, frequency, count) > endDate) count--;
  return count;
}

/** Field → message for a plan that can't be saved; empty when it's fine. */
export function validatePlan(plan: TargetPlan): Record<string, string> {
  const errors: Record<string, string> = {};
  const strategy = TARGET_STRATEGIES[plan.kind];
  if (!isValidISODate(plan.startDate)) errors.startDate = 'Enter a valid date';
  if (!Number.isInteger(plan.count) || plan.count < 1) errors.count = 'The end must be after the start';
  else if (plan.count > MAX_TARGET_PERIODS) errors.count = `At most ${MAX_TARGET_PERIODS} deposits`;
  if (!Number.isSafeInteger(plan.startAmount) || plan.startAmount <= 0) errors.startAmount = 'The first deposit must be more than zero';
  if (!Number.isSafeInteger(plan.step)) errors.step = 'Enter the step in ₹';
  else if (strategy.step === 'up' && plan.step < 0) errors.step = 'The step cannot be negative';
  else if (strategy.step === 'down' && plan.step > 0) errors.step = 'A step-down plan saves less each time';
  else if (strategy.step === 'none' && plan.step !== 0) errors.step = 'A flat plan has no step';
  if (plan.kind === 'goal') {
    if (plan.goalTotal === null || !Number.isSafeInteger(plan.goalTotal) || plan.goalTotal <= 0) errors.goalTotal = 'Enter the total to save';
    else if (plan.goalTotal > MAX_TARGET_PAISE) errors.goalTotal = 'That is more than ₹10 crore';
  }
  if (Object.keys(errors).length > 0) return errors;
  const amounts = planAmounts(plan);
  if (amounts.some((a) => a <= 0)) {
    errors[plan.kind === 'goal' ? 'goalTotal' : 'step'] = plan.kind === 'goal' ? 'The first deposit is too high for this total' : 'Some deposits would be zero or less';
  } else if (amounts.some((a) => a > MAX_TARGET_PAISE) || amounts.reduce((s, a) => s + a, 0) > MAX_TARGET_PAISE) {
    errors.startAmount = 'That is more than ₹10 crore';
  }
  return errors;
}
