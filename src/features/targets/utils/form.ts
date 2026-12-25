import { countUntil, goalOptions, MAX_TARGET_PERIODS, validatePlan, type GoalOptions } from '@/lib/engine/targets';
import { isValidISODate } from '@/lib/engine/dates';
import type { ISODate } from '@/types/domain';
import type { MissedRule, Target, TargetFrequency, TargetIcon, TargetKind, TargetPlan } from '@/types/targets';
import type { NoteColor } from '@/types/notes';
import { parseAmount } from '@/utils/parse';
import type { TargetInput } from '../schemas/targetSchemas';

/** What the create/edit form holds: strings, as typed. */
export interface TargetFormValues {
  name: string;
  kind: TargetKind;
  frequency: TargetFrequency;
  startDate: string;
  /** End by a number of deposits, or by a date. */
  endMode: 'count' | 'date';
  count: string;
  endDate: string;
  startAmount: string;
  /** Always typed as a positive amount; a step-down plan subtracts it. */
  step: string;
  goalTotal: string;
  goalOption: 'flat' | 'step_up';
  /** Goal first, step up: the first deposit. Blank uses the suggestion. */
  goalFirst: string;
  missedRule: MissedRule;
  accountLabel: string;
  /** '' for none, 'due:<id>' or 'loan:<id>'. */
  saveFor: string;
  color: NoteColor;
  icon: TargetIcon;
  notes: string;
  /** "The most I can save in a month", for the preview's warning. Not part of the target. */
  monthlyCap: string;
}

export function emptyFormValues(today: ISODate): TargetFormValues {
  return {
    name: '',
    kind: 'step_up',
    frequency: 'weekly',
    startDate: today,
    endMode: 'count',
    count: '52',
    endDate: '',
    startAmount: '',
    step: '',
    goalTotal: '',
    goalOption: 'flat',
    goalFirst: '',
    missedRule: 'carry',
    accountLabel: '',
    saveFor: '',
    color: 'yellow',
    icon: 'flag',
    notes: '',
    monthlyCap: '',
  };
}

const rupees = (paise: number) => String(paise / 100);

/** A stored target (or a preset) as form values. */
export function toFormValues(t: TargetInput | Target, monthlyCap: number | null): TargetFormValues {
  const goal = t.kind === 'goal';
  return {
    name: t.name,
    kind: t.kind,
    frequency: t.frequency,
    startDate: t.startDate,
    endMode: 'count',
    count: String(t.count),
    endDate: '',
    startAmount: goal ? '' : rupees(t.startAmount),
    step: goal || t.step === 0 ? '' : rupees(Math.abs(t.step)),
    goalTotal: goal && t.goalTotal ? rupees(t.goalTotal) : '',
    goalOption: goal && t.step > 0 ? 'step_up' : 'flat',
    goalFirst: goal && t.step > 0 ? rupees(t.startAmount) : '',
    missedRule: t.missedRule,
    accountLabel: t.accountLabel ?? '',
    saveFor: t.allocDueId ? `due:${t.allocDueId}` : t.allocLoanId ? `loan:${t.allocLoanId}` : '',
    color: t.color as NoteColor,
    icon: t.icon as TargetIcon,
    notes: t.notes ?? '',
    monthlyCap: monthlyCap ? rupees(monthlyCap) : '',
  };
}

export interface FormResult {
  /** Set when every field is valid. */
  input: TargetInput | null;
  /** The plan, when its numbers are complete and valid (for the preview), even if another field is not. */
  plan: TargetPlan | null;
  /** Goal first: both options, when the total and count are known. */
  goal: GoalOptions | null;
  errors: Record<string, string>;
  monthlyCap: number | null;
}

const toPaise = (s: string): number | null => {
  const n = parseAmount(s);
  return n === null ? null : Math.round(n * 100);
};

/**
 * Check the form and turn it into a target. Field names in `errors` match the
 * form's fields, so each message shows under its input.
 */
export function readTargetForm(v: TargetFormValues): FormResult {
  const errors: Record<string, string> = {};
  if (!v.name.trim()) errors.name = 'Give it a name';
  else if (v.name.trim().length > 60) errors.name = 'Keep it under 60 characters';
  if (!isValidISODate(v.startDate)) errors.startDate = 'Enter a valid date';

  let count: number | null = null;
  if (v.endMode === 'count') {
    const n = Number(v.count.trim());
    if (!v.count.trim() || !Number.isInteger(n)) errors.count = 'Enter how many deposits';
    else if (n < 1) errors.count = 'At least one deposit';
    else if (n > MAX_TARGET_PERIODS) errors.count = `At most ${MAX_TARGET_PERIODS} deposits`;
    else count = n;
  } else if (!isValidISODate(v.endDate)) errors.endDate = 'Enter the end date';
  else if (!errors.startDate && v.endDate <= v.startDate) errors.endDate = 'The end must be after the start';
  else if (!errors.startDate) {
    const n = countUntil(v.startDate as ISODate, v.frequency, v.endDate as ISODate);
    if (n > MAX_TARGET_PERIODS) errors.endDate = `That is more than ${MAX_TARGET_PERIODS} deposits`;
    else count = n;
  }

  let startAmount: number | null = null;
  let step = 0;
  let goalTotal: number | null = null;
  let goal: GoalOptions | null = null;
  if (v.kind === 'goal') {
    goalTotal = toPaise(v.goalTotal);
    if (goalTotal === null || goalTotal <= 0) {
      errors.goalTotal = 'Enter the total to save';
      goalTotal = null;
    }
    const first = v.goalFirst.trim() ? toPaise(v.goalFirst) : undefined;
    if (first === null || (first !== undefined && first <= 0)) errors.goalFirst = 'The first deposit must be more than zero';
    if (goalTotal !== null && count !== null && !errors.goalFirst) {
      goal = goalOptions(goalTotal, count, first ?? undefined);
      const chosen = v.goalOption === 'step_up' ? goal.stepUp : goal.flat;
      if (!chosen) errors.goalFirst = 'Too high to step up from: try a smaller first deposit';
      else {
        startAmount = chosen.startAmount;
        step = chosen.step;
      }
    }
  } else {
    startAmount = toPaise(v.startAmount);
    if (startAmount === null || startAmount <= 0) {
      errors.startAmount = 'The first deposit must be more than zero';
      startAmount = null;
    }
    if (v.kind !== 'flat') {
      const s = v.step.trim() ? toPaise(v.step) : 0;
      if (s === null || s < 0) errors.step = 'Enter the step in ₹ (0 or more)';
      else step = v.kind === 'step_down' ? -s : s;
    }
  }

  let plan: TargetPlan | null = null;
  if (count !== null && startAmount !== null && !errors.startDate && !errors.step && !errors.goalTotal && !errors.goalFirst) {
    const candidate: TargetPlan = { kind: v.kind, frequency: v.frequency, startDate: v.startDate as ISODate, count, startAmount, step, goalTotal };
    const planErrors = validatePlan(candidate);
    for (const [field, message] of Object.entries(planErrors)) {
      const key = field === 'count' && v.endMode === 'date' ? 'endDate' : v.kind === 'goal' && field === 'startAmount' ? 'goalTotal' : field;
      errors[key] ??= message;
    }
    if (Object.keys(planErrors).length === 0) plan = candidate;
  }

  let monthlyCap: number | null = null;
  if (v.monthlyCap.trim()) {
    monthlyCap = toPaise(v.monthlyCap);
    if (monthlyCap === null || monthlyCap <= 0) {
      errors.monthlyCap = 'Enter an amount in ₹, or leave it blank';
      monthlyCap = null;
    }
  }
  if (v.accountLabel.trim().length > 40) errors.accountLabel = 'Keep it under 40 characters';

  const [linkKind, linkId] = v.saveFor.split(':');
  const input: TargetInput | null =
    plan && Object.keys(errors).length === 0
      ? {
          name: v.name.trim(),
          ...plan,
          missedRule: v.missedRule,
          accountLabel: v.accountLabel.trim() || null,
          allocDueId: linkKind === 'due' && linkId ? linkId : null,
          allocLoanId: linkKind === 'loan' && linkId ? linkId : null,
          color: v.color,
          icon: v.icon,
          notes: v.notes.trim() || null,
        }
      : null;
  return { input, plan, goal, errors, monthlyCap };
}
