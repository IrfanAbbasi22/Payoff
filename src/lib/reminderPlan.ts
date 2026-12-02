import type { ReminderSettings } from '../db/repositories/settings';
import type { ISODate, ScheduleRow } from '../domain/types';
import { daysBetween, parts } from '../engine/dates';
import { formatDate, formatINR } from './format';

export type ReminderKind = 'd_minus_3' | 'd_minus_1' | 'due_day' | 'overdue';

export interface PlannedReminder {
  /** Stable id: the same EMI and kind always maps to the same notification. */
  id: string;
  loanId: string;
  seq: number;
  kind: ReminderKind;
  fireAt: Date;
  title: string;
  body: string;
  /** Route the notification opens. */
  url: string;
}

export interface ReminderLoan {
  id: string;
  name: string;
  status: 'active' | 'closed' | 'archived';
  schedule: readonly Pick<ScheduleRow, 'seq' | 'dueDate' | 'dueAmount' | 'status'>[];
}

/** iOS keeps at most 64 pending local notifications per app; leave headroom. */
export const MAX_SCHEDULED = 60;
/** Only plan this far ahead; the plan is rebuilt every time data changes or the app opens. */
export const HORIZON_DAYS = 45;
/** Overdue nudges, in days after the due date. */
export const OVERDUE_DAYS = [1, 3, 7] as const;

function at(date: ISODate, offsetDays: number, hour: number): Date {
  const { y, m, d } = parts(date);
  return new Date(y, m - 1, d + offsetDays, hour, 0, 0, 0);
}

/**
 * Work out every local notification that should be pending right now. Pure,
 * so it is unit-tested; the platform layer just cancels and re-schedules.
 * Paid EMIs never get reminders and nothing is ever marked paid by a reminder.
 */
export function planReminders(loans: readonly ReminderLoan[], settings: ReminderSettings, now: Date, today: ISODate): PlannedReminder[] {
  if (!settings.enabled) return [];
  const out: PlannedReminder[] = [];
  for (const loan of loans) {
    if (loan.status !== 'active') continue;
    for (const row of loan.schedule) {
      if (row.status === 'paid' || row.dueAmount <= 0) continue;
      const daysToDue = daysBetween(today, row.dueDate);
      if (daysToDue > HORIZON_DAYS) break;
      const amount = formatINR(row.dueAmount);
      const when = formatDate(row.dueDate);
      const candidates: [ReminderKind, number, string, string][] = [];
      if (settings.threeDaysBefore) candidates.push(['d_minus_3', -3, `${loan.name} EMI due in 3 days`, `${amount} on ${when}`]);
      if (settings.dayBefore) candidates.push(['d_minus_1', -1, `${loan.name} EMI due tomorrow`, `${amount} on ${when}. Keep the balance ready.`]);
      if (settings.dueDay) candidates.push(['due_day', 0, `${loan.name} EMI due today`, `${amount} is due today. Tap to record it once paid.`]);
      if (settings.overdue) {
        for (const n of OVERDUE_DAYS) {
          candidates.push(['overdue', n, `${loan.name} EMI overdue`, `${amount} was due on ${when}. Pay it to avoid late fees, then record it.`]);
        }
      }
      for (const [kind, offset, title, body] of candidates) {
        const fireAt = at(row.dueDate, offset, settings.hour);
        if (fireAt.getTime() <= now.getTime()) continue;
        out.push({
          id: `${loan.id}:${row.seq}:${kind}${kind === 'overdue' ? `:${offset}` : ''}`,
          loanId: loan.id,
          seq: row.seq,
          kind,
          fireAt,
          title,
          body,
          url: `/payment/new?loanId=${encodeURIComponent(loan.id)}&seq=${row.seq}`,
        });
      }
    }
  }
  out.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.id.localeCompare(b.id));
  return out.slice(0, MAX_SCHEDULED);
}
