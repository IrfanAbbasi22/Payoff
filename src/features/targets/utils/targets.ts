import { goalOptions, TARGET_STRATEGIES } from '@/lib/engine/targets';
import type { ISODate } from '@/types/domain';
import type { ColorKey, IconName } from '@/components/ui';
import type { MissedRule, PeriodStatus, TargetFrequency, TargetPeriod, TargetStatus, TargetSummary } from '@/types/targets';
import type { TargetInput } from '../schemas/targetSchemas';
import { formatDate, formatINR } from '@/utils/format';

export const FREQUENCY_LABELS: Record<TargetFrequency, { every: string; noun: string; plural: string }> = {
  weekly: { every: 'a week', noun: 'week', plural: 'weeks' },
  monthly: { every: 'a month', noun: 'month', plural: 'months' },
};

export const MISSED_RULE_LABELS: Record<MissedRule, { label: string; about: string }> = {
  carry: { label: 'Add to the next deposit', about: 'A missed amount is added to the next deposit.' },
  spread: { label: 'Spread over the rest', about: 'A missed amount is shared out over the deposits left.' },
  skip: { label: 'Let it go', about: 'A missed amount is dropped, and the total goes down.' },
};

export const PERIOD_STATUS_LABELS: Record<PeriodStatus, string> = {
  paid: 'Paid',
  partial: 'Part paid',
  missed: 'Missed',
  skipped: 'Skipped',
  pending: 'Due',
};

/** The label for a period's status, with overdue for one past its date. */
export function periodStatusLabel(p: TargetPeriod): string {
  return p.status === 'pending' && p.pastDue ? 'Overdue' : PERIOD_STATUS_LABELS[p.status];
}

export const TARGET_STATUS_BADGE: Record<TargetStatus, { label: string; fg: ColorKey; bg: ColorKey; icon?: IconName }> = {
  active: { label: 'Active', fg: 'primary', bg: 'primarySoft' },
  paused: { label: 'Paused', fg: 'textMuted', bg: 'surfaceAlt', icon: 'time' },
  completed: { label: 'Completed', fg: 'primary', bg: 'primarySoft', icon: 'checkmark-circle' },
  archived: { label: 'Archived', fg: 'textMuted', bg: 'surfaceAlt', icon: 'archive' },
};

/** "On track", or "Behind by ₹X". */
export function trackLine(behind: number): string {
  return behind > 0 ? `Behind by ${formatINR(behind)}` : 'On track';
}

/** "Next: ₹150 on 18 Jan", or what stands instead. */
export function nextLine(s: TargetSummary): string {
  if (s.status === 'archived') return 'Archived';
  if (s.status === 'paused') return `Paused since ${formatDate(s.pausedSince!, 'd MMM')}`;
  if (!s.next) return 'Every deposit is recorded';
  const when = s.next.pastDue ? `was due ${formatDate(s.next.dueDate, 'd MMM')}` : `on ${formatDate(s.next.dueDate, 'd MMM')}`;
  return `Next ${formatINR(s.next.planned)} ${when}`;
}

/** One line on the plan: "₹50, adding ₹50 a week, 52 deposits". */
export function planLine(t: Pick<TargetSummary['target'], 'kind' | 'frequency' | 'startAmount' | 'step' | 'count' | 'goalTotal'>): string {
  const f = FREQUENCY_LABELS[t.frequency];
  const deposits = `${t.count} ${t.count === 1 ? 'deposit' : 'deposits'}`;
  if (t.step === 0) return `${formatINR(t.startAmount)} ${f.every}, ${deposits}`;
  const change = t.step > 0 ? `adding ${formatINR(t.step)}` : `${formatINR(-t.step)} less`;
  return `${formatINR(t.startAmount)} first, then ${change} each ${f.noun}, ${deposits}`;
}

export function strategyLabel(kind: TargetSummary['target']['kind']): string {
  return TARGET_STRATEGIES[kind].label;
}

export const PRESETS = {
  weekly50: { label: '₹50 weekly challenge', about: '₹50 in week one, ₹50 more each week. ₹68,900 in a year.' },
  lakh12: { label: '₹1 lakh in 12 months', about: 'A flat ₹8,334 a month, the last month a little less.' },
} as const;
export type PresetKey = keyof typeof PRESETS;

export function isPreset(key: string | undefined): key is PresetKey {
  return key === 'weekly50' || key === 'lakh12';
}

/** A preset as a ready-to-save target starting `today`. */
export function presetInput(key: PresetKey, today: ISODate): TargetInput {
  const common = { startDate: today, missedRule: 'carry' as const, accountLabel: null, allocDueId: null, allocLoanId: null, notes: null };
  if (key === 'weekly50') {
    return { ...common, name: PRESETS.weekly50.label, kind: 'step_up', frequency: 'weekly', count: 52, startAmount: 5000, step: 5000, goalTotal: null, color: 'yellow', icon: 'flag' };
  }
  const { flat } = goalOptions(100_000_00, 12);
  return { ...common, name: PRESETS.lakh12.label, kind: 'goal', frequency: 'monthly', count: 12, startAmount: flat.startAmount, step: 0, goalTotal: 100_000_00, color: 'green', icon: 'wallet' };
}
