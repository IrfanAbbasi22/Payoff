import { addMonthsClamped, daysBetween, parts } from '@/lib/engine/dates';
import type { ISODate } from '@/types/domain';
import type { Due, DueDateChange, DueEmi, DueGroup, DuePayment, DuesState, DueSummary } from '@/types/dues';

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Most EMIs a plan may have (10 years). */
export const MAX_DUE_EMIS = 120;

/**
 * Monthly EMI dates from the first to the last EMI. Months between take the
 * first EMI's day, clamped to shorter months; the last is the date given.
 */
export function instalmentDates(firstDue: ISODate, lastDue: ISODate): ISODate[] {
  if (lastDue < firstDue) throw new RangeError('The last EMI date is before the first');
  const f = parts(firstDue);
  const l = parts(lastDue);
  const count = l.y * 12 + l.m - (f.y * 12 + f.m) + 1;
  if (count > MAX_DUE_EMIS) throw new RangeError(`At most ${MAX_DUE_EMIS} EMIs`);
  const dates: ISODate[] = [];
  for (let k = 0; k < count - 1; k++) dates.push(addMonthsClamped(firstDue, k, f.d));
  dates.push(lastDue);
  return dates;
}

/** Work out a due's figures as of `asOf`. Payments fill the oldest unpaid EMI first. */
export function summarizeDue(due: Due, payments: readonly DuePayment[], changes: readonly DueDateChange[], asOf: ISODate): DueSummary {
  const own = payments.filter((p) => p.dueId === due.id);
  const received = own.reduce((s, p) => s + p.amount, 0);
  let total: number;
  let paid: number;
  let schedule: DueEmi[] = [];
  let nextDue: DueSummary['nextDue'] = null;
  let receivedCount = 0;
  let emiCount = 0;

  if (due.kind === 'instalments' && due.emi && due.firstDue && due.lastDue) {
    const emi = due.emi;
    const dates = instalmentDates(due.firstDue, due.lastDue);
    let pool = received;
    schedule = dates.map((dueDate, i) => {
      const covered = Math.min(emi, Math.max(0, pool));
      pool -= covered;
      const status: DueEmi['status'] = covered >= emi ? 'paid' : dueDate < asOf ? 'overdue' : covered > 0 ? 'partial' : 'pending';
      return { number: due.priorReceived + i + 1, dueDate, amount: emi, paid: covered, status };
    });
    total = emi * (due.priorReceived + dates.length);
    paid = emi * due.priorReceived + received;
    emiCount = due.priorReceived + dates.length;
    receivedCount = due.priorReceived + schedule.filter((e) => e.status === 'paid').length;
    const open = schedule.find((e) => e.status !== 'paid');
    if (open) nextDue = { date: open.dueDate, amount: open.amount - open.paid };
  } else {
    total = due.amount ?? 0;
    paid = received;
    if (due.dueOn && total - paid > 0) nextDue = { date: due.dueOn, amount: total - paid };
  }

  const outstanding = Math.max(0, total - paid);
  const settled = due.settledOn !== null || outstanding === 0;
  if (settled) nextDue = null;
  const daysLeft = nextDue ? daysBetween(asOf, nextDue.date) : null;
  return {
    due,
    payments: [...own].sort((a, b) => byText(b.paidOn, a.paidOn) || byText(b.createdAt, a.createdAt)),
    changes: changes.filter((c) => c.dueId === due.id).sort((a, b) => byText(a.createdAt, b.createdAt)),
    total,
    paid,
    left: settled ? 0 : outstanding,
    forgiven: due.settledOn !== null ? outstanding : 0,
    status: settled ? 'settled' : daysLeft !== null && daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'due_today' : 'upcoming',
    nextDue,
    daysLeft,
    schedule,
    receivedCount,
    emiCount,
  };
}

function group(items: DueSummary[]): DueGroup {
  const sorted = [...items].sort(
    (a, b) =>
      Number(b.status === 'overdue') - Number(a.status === 'overdue') ||
      byText(a.nextDue?.date ?? '9999', b.nextDue?.date ?? '9999') ||
      byText(a.due.createdAt, b.due.createdAt),
  );
  return { total: items.reduce((s, i) => s + i.total, 0), left: items.reduce((s, i) => s + i.left, 0), items: sorted };
}

/** Every due worked out, in two groups (they owe you, you owe) plus the settled ones. */
export function summarizeDues(dues: readonly Due[], payments: readonly DuePayment[], changes: readonly DueDateChange[], asOf: ISODate): DuesState['summary'] {
  const all = dues.map((d) => summarizeDue(d, payments, changes, asOf));
  const open = all.filter((s) => s.status !== 'settled');
  return {
    toMe: group(open.filter((s) => s.due.direction === 'to_me')),
    byMe: group(open.filter((s) => s.due.direction === 'by_me')),
    settled: all.filter((s) => s.status === 'settled').sort((a, b) => byText(b.due.updatedAt, a.due.updatedAt)),
  };
}

/** Names used on earlier dues, most recent first, for quick picks. */
export function recentNames(dues: readonly Due[], limit = 8): string[] {
  return [...new Set([...dues].sort((a, b) => byText(b.createdAt, a.createdAt)).map((d) => d.personName))].slice(0, limit);
}
