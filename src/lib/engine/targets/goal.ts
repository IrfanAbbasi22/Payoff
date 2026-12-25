import type { TargetPlan } from '@/types/targets';
const RUPEE = 100;

export interface GoalOption {
  startAmount: number;
  step: number;
  /** The last deposit, adjusted so the total is exact. */
  last: number;
}

export interface GoalOptions {
  flat: GoalOption;
  /** Null when the first deposit is too high to step up from (the total is reached sooner). */
  stepUp: GoalOption | null;
  /** The first deposit the step-up option starts from. */
  stepUpStart: number;
}

/** A sensible first deposit for a step-up plan: half the flat amount, in whole ₹100s (at least ₹1). */
export function suggestedStepUpStart(total: number, count: number): number {
  const half = Math.ceil(total / count) / 2;
  return Math.max(RUPEE, Math.floor(half / (100 * RUPEE)) * 100 * RUPEE);
}

/**
 * Deposits that reach `total` in `count` periods, both ways:
 * - flat: the total over the periods, rounded up to the rupee; the last deposit is a little smaller.
 * - step up: from `firstAmount`, the step (rounded down to the rupee) that reaches the total; the last deposit takes the rest.
 */
export function goalOptions(total: number, count: number, firstAmount?: number): GoalOptions {
  let per = Math.ceil(total / count / RUPEE) * RUPEE;
  // A total under ₹1 a period can't round up; round down instead and let the last deposit take more.
  if (total - per * (count - 1) <= 0) per = Math.floor(total / count / RUPEE) * RUPEE;
  const flat: GoalOption = { startAmount: per, step: 0, last: total - per * (count - 1) };
  const stepUpStart = firstAmount ?? suggestedStepUpStart(total, count);
  let stepUp: GoalOption | null = null;
  if (count > 1) {
    const triangle = (count * (count - 1)) / 2;
    const step = Math.floor((total - stepUpStart * count) / triangle / RUPEE) * RUPEE;
    if (step >= 0) {
      const last = total - (stepUpStart * (count - 1) + step * (((count - 1) * (count - 2)) / 2));
      if (last > 0) stepUp = { startAmount: stepUpStart, step, last };
    }
  }
  return { flat, stepUp, stepUpStart };
}

/** The goal-first plan for a chosen option. */
export function goalPlan(base: Omit<TargetPlan, 'kind' | 'startAmount' | 'step'>, option: GoalOption): TargetPlan {
  return { ...base, kind: 'goal', startAmount: option.startAmount, step: option.step };
}
