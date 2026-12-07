import { format } from 'date-fns';

import { parts } from '@/lib/engine/dates';
import type { CashCycle, CashEntry, CycleSummary } from '@/types/cashbook';
import type { ISODate } from '@/types/domain';

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Cycles in their chain order: by start date, then when they were created. */
export function orderCycles(cycles: readonly CashCycle[]): CashCycle[] {
  return [...cycles].sort((a, b) => byText(a.openedOn, b.openedOn) || byText(a.createdAt, b.createdAt) || byText(a.id, b.id));
}

function orderEntries(entries: readonly CashEntry[]): CashEntry[] {
  return [...entries].sort((a, b) => byText(a.entryDate, b.entryDate) || byText(a.createdAt, b.createdAt) || byText(a.id, b.id));
}

/**
 * Work out every cycle's figures. A cycle opens with the previous cycle's
 * available balance unless the user set its opening; the first cycle opens at
 * zero unless set. Corrections to an earlier cycle therefore flow forward.
 */
export function summarizeCycles(cycles: readonly CashCycle[], entries: readonly CashEntry[]): CycleSummary[] {
  const byCycle = new Map<string, CashEntry[]>();
  for (const e of entries) byCycle.set(e.cycleId, [...(byCycle.get(e.cycleId) ?? []), e]);
  const out: CycleSummary[] = [];
  let previous = 0;
  for (const cycle of orderCycles(cycles)) {
    const own = orderEntries(byCycle.get(cycle.id) ?? []);
    const carried = cycle.openingOverride === null;
    const opening = carried ? previous : cycle.openingOverride!;
    const totalIn = own.filter((e) => e.kind === 'in').reduce((s, e) => s + e.amount, 0);
    const totalOut = own.filter((e) => e.kind === 'out').reduce((s, e) => s + e.amount, 0);
    const available = opening + totalIn - totalOut;
    out.push({ cycle, opening, carried, totalIn, totalOut, available, entries: own });
    previous = available;
  }
  return out;
}

/**
 * The override to store after the opening editor is saved. A carried opening
 * saved unchanged (say, only the start date was edited) stays carried, so later
 * corrections to earlier cycles keep flowing into it.
 */
export function overrideAfterEdit(s: CycleSummary, paise: number): number | null {
  return s.carried && paise === s.opening ? null : paise;
}

/** Expense labels used in a business, most used first (ties alphabetical), for quick picks. */
export function topLabels(cycles: readonly CycleSummary[], limit = 8): string[] {
  const counts = new Map<string, number>();
  for (const s of cycles) for (const e of s.entries) if (e.kind === 'out' && e.label) counts.set(e.label, (counts.get(e.label) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || byText(a[0], b[0]))
    .slice(0, limit)
    .map(([label]) => label);
}

/** Rupees as the user writes them on WhatsApp: no ₹, no commas, paise only when non-zero ("17376", "-493", "1234.50"). */
export function formatPlainRupees(paise: number): string {
  const abs = Math.abs(Math.round(paise));
  const fraction = abs % 100;
  const decimals = fraction ? `.${String(fraction).padStart(2, '0')}` : '';
  return `${paise < 0 ? '-' : ''}${Math.floor(abs / 100)}${decimals}`;
}

const localDate = (d: ISODate) => {
  const p = parts(d);
  return new Date(p.y, p.m - 1, p.d);
};

/** "21 Nov – 23 Nov 2026", or "24 Nov 2026 – now" while open. */
export function cycleRange(s: CycleSummary): string {
  const start = localDate(s.cycle.openedOn);
  if (!s.cycle.closedAt) return `${format(start, 'd MMM yyyy')} – now`;
  const counted = new Date(s.cycle.closedAt);
  const sameYear = start.getFullYear() === counted.getFullYear();
  return `${format(start, sameYear ? 'd MMM' : 'd MMM yyyy')} – ${format(counted, 'd MMM yyyy')}`;
}

/** "23 Nov 10:00 PM": when the cash was counted. Null while open. */
export function countedAt(s: CycleSummary): string | null {
  return s.cycle.closedAt ? format(new Date(s.cycle.closedAt), 'd MMM h:mm a') : null;
}

/**
 * "24 Nov - 30 Nov 2026 - (30 Nov - 8PM)" once counted, "24 Nov 2026 - now"
 * while open: the heading of the user's notes. Like cycleRange, the start
 * carries its own year only when the cycle crosses into a new one.
 */
function shareHeading(s: CycleSummary): string {
  const start = localDate(s.cycle.openedOn);
  if (!s.cycle.closedAt) return `${format(start, 'd MMM yyyy')} - now`;
  const counted = new Date(s.cycle.closedAt);
  const sameYear = start.getFullYear() === counted.getFullYear();
  const day = format(counted, 'd MMM');
  const time = format(counted, counted.getMinutes() === 0 ? 'ha' : 'h:mma');
  return `${format(start, sameYear ? 'd MMM' : 'd MMM yyyy')} - ${format(counted, 'd MMM yyyy')} - (${day} - ${time})`;
}

/**
 * A cycle as the user writes it on WhatsApp: the cycle date as the only
 * heading, money received listed straight under it, then expenses. *Stars*
 * make WhatsApp show the heading, totals, "Expenses" and the balance in bold.
 */
export function summaryText(s: CycleSummary): string {
  const income: string[] = [];
  const expenses: string[] = [];
  let inTotal = s.totalIn;
  let outTotal = s.totalOut;
  if (s.opening > 0) {
    income.push(`${formatPlainRupees(s.opening)} - Previous Balance`);
    inTotal += s.opening;
  } else if (s.opening < 0) {
    expenses.push(`${formatPlainRupees(-s.opening)} - Previous Balance`);
    outTotal -= s.opening;
  }
  for (const e of s.entries) {
    if (e.kind === 'in') {
      income.push(`${formatPlainRupees(e.amount)} - ${e.note ?? e.label ?? format(localDate(e.entryDate), 'd MMMM yyyy')}`);
    } else {
      expenses.push(`${formatPlainRupees(e.amount)} - ${e.label ?? 'Expense'}${e.note ? ` (${e.note})` : ''}`);
    }
  }
  return [
    `*${shareHeading(s)}*`,
    ...income,
    `*= ${formatPlainRupees(inTotal)}*`,
    '',
    '*Expenses*',
    ...expenses,
    `*= ${formatPlainRupees(outTotal)}*`,
    '',
    `Available Balance - *${formatPlainRupees(s.available)}*`,
  ].join('\n');
}
