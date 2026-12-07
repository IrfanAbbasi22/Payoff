import { orderCycles, overrideAfterEdit, summarizeCycles, summaryText, topLabels } from '@/features/cashbook/utils/cashbook';
import type { CashCycle, CashEntry, CashKind } from '@/types/cashbook';
import type { ISODate, Paise } from '@/types/domain';
import { parseSignedAmount } from '@/utils/parse';

let n = 0;
const cycle = (id: string, openedOn: string, over: Partial<CashCycle> = {}): CashCycle => ({
  id,
  businessId: 'b',
  openedOn: openedOn as ISODate,
  closedAt: null,
  openingOverride: null,
  createdAt: `2026-11-01T00:00:0${++n % 10}.000Z`,
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...over,
});
const entry = (cycleId: string, kind: CashKind, rupees: number, date: string, label: string | null = null, note: string | null = null): CashEntry => ({
  id: `e${++n}`,
  cycleId,
  kind,
  entryDate: date as ISODate,
  amount: (rupees * 100) as Paise,
  label,
  note,
  createdAt: `2026-11-30T00:00:${String(n % 60).padStart(2, '0')}.000Z`,
  updatedAt: '2026-11-30T00:00:00.000Z',
});

// The user's two cycles from their notes (21–23 Nov and 24–30 Nov 2026).
const c1 = cycle('c1', '2026-11-21', { openingOverride: 320300 as Paise, closedAt: new Date(2026, 10, 23, 22, 0).toISOString() });
const c2 = cycle('c2', '2026-11-24');
const e1 = [
  entry('c1', 'in', 3975, '2026-11-21'),
  entry('c1', 'in', 2000, '2026-11-21'),
  entry('c1', 'in', 2400, '2026-11-22'),
  entry('c1', 'in', 423, '2026-11-23'),
  entry('c1', 'out', 264, '2026-11-23', 'Other'),
  entry('c1', 'out', 7100, '2026-11-23', 'CC bill'),
  entry('c1', 'out', 130, '2026-11-23', 'Nihari'),
  entry('c1', 'out', 5000, '2026-11-23', 'Cash save'),
];
const e2 = [
  entry('c2', 'in', 7300, '2026-11-24'),
  entry('c2', 'in', 4550, '2026-11-25'),
  entry('c2', 'in', 1600, '2026-11-26'),
  entry('c2', 'in', 3926, '2026-11-28'),
  entry('c2', 'out', 320, '2026-11-29', 'Other/charges'),
  entry('c2', 'out', 360, '2026-11-29', 'Food'),
  entry('c2', 'out', 480, '2026-11-29', 'Kalakand'),
  entry('c2', 'out', 2185, '2026-11-29', 'Cab'),
  entry('c2', 'out', 7200, '2026-11-30', 'CC bill'),
  entry('c2', 'out', 770, '2026-11-30', 'Mere se wapsi add karne hai'),
];

describe('cash book calculations', () => {
  test('carries the balance forward', () => {
    const [s1, s2] = summarizeCycles([c1, c2], [...e1, ...e2]);
    expect(s1).toMatchObject({ opening: 320300, carried: false, totalIn: 879800, totalOut: 1249400, available: -49300 });
    expect(s2).toMatchObject({ opening: -49300, carried: true, totalIn: 1737600, totalOut: 1131500, available: 556800 });
  });

  test('override wins and can be zero', () => {
    const withOverride = summarizeCycles([c1, { ...c2, openingOverride: -60000 as Paise }], [...e1, ...e2])[1]!;
    expect(withOverride.available).toBe(546100);
    const zero = summarizeCycles([c1, { ...c2, openingOverride: 0 as Paise }], [...e1, ...e2])[1]!;
    expect(zero).toMatchObject({ opening: 0, carried: false });
  });

  test('orders cycles by openedOn then createdAt', () => {
    expect(orderCycles([c2, c1]).map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(summarizeCycles([c2, c1], [...e2, ...e1]).map((s) => s.available)).toEqual(summarizeCycles([c1, c2], [...e1, ...e2]).map((s) => s.available));
    const sameDay = [cycle('late', '2026-11-24', { createdAt: '2026-11-24T10:00:00.000Z' }), cycle('early', '2026-11-24', { createdAt: '2026-11-24T09:00:00.000Z' })];
    expect(orderCycles(sameDay).map((c) => c.id)).toEqual(['early', 'late']);
  });

  test('first cycle without override opens at zero', () => {
    const [s] = summarizeCycles([cycle('only', '2026-12-01')], [entry('only', 'in', 100, '2026-12-01')]);
    expect(s).toMatchObject({ opening: 0, carried: true, available: 10000 });
  });

  test('summary text matches the notes', () => {
    const [s1] = summarizeCycles([c1, c2], [...e1, ...e2]);
    expect(summaryText(s1!)).toBe(
      // The user's own WhatsApp layout: *bold* heading, totals, "Expenses" and the balance figure.
      [
        '*21 Nov - 23 Nov 2026 - (23 Nov - 10PM)*',
        '3203 - Previous Balance',
        '3975 - 21 November 2026',
        '2000 - 21 November 2026',
        '2400 - 22 November 2026',
        '423 - 23 November 2026',
        '*= 12001*',
        '',
        '*Expenses*',
        '264 - Other',
        '7100 - CC bill',
        '130 - Nihari',
        '5000 - Cash save',
        '*= 12494*',
        '',
        'Available Balance - *-493*',
      ].join('\n'),
    );
  });

  test('open cycle heading and negative opening', () => {
    const s2 = summarizeCycles([c1, c2], [...e1, ...e2])[1]!;
    const text = summaryText(s2);
    expect(text.startsWith('*24 Nov 2026 - now*\n7300 - 24 November 2026')).toBe(true);
    expect(text).toContain('*Expenses*\n493 - Previous Balance\n320 - Other/charges');
    expect(text.endsWith('Available Balance - *5568*')).toBe(true);
    expect(text).not.toContain('Paradise Boutique');
  });

  test('count time with minutes', () => {
    const [s] = summarizeCycles([cycle('m', '2026-11-24', { closedAt: new Date(2026, 10, 30, 20, 30).toISOString() })], []);
    expect(summaryText(s!).split('\n')[0]).toBe('*24 Nov - 30 Nov 2026 - (30 Nov - 8:30PM)*');
  });

  test('a cycle across the new year carries both years', () => {
    const [s] = summarizeCycles([cycle('y', '2026-12-29', { closedAt: new Date(2027, 0, 2, 21).toISOString() })], []);
    expect(summaryText(s!).split('\n')[0]).toBe('*29 Dec 2026 - 2 Jan 2027 - (2 Jan - 9PM)*');
  });

  test('notes and paise in the text', () => {
    const c = cycle('p', '2026-12-01');
    const [s] = summarizeCycles([c], [entry('p', 'in', 1234.5, '2026-12-01', null, 'UPI'), entry('p', 'out', 50, '2026-12-01', 'Food', 'tea')]);
    const text = summaryText(s!);
    expect(text).toContain('1234.50 - UPI');
    expect(text).toContain('50 - Food (tea)');
    expect(text).not.toContain('Previous Balance');
  });

  test('topLabels: most used expense labels first, at most eight', () => {
    const extra = ['Food', 'Food', 'Cab', 'a', 'b', 'c', 'd', 'e', 'f'].map((l) => entry('c2', 'out', 1, '2026-11-30', l));
    const summaries = summarizeCycles([c1, c2], [...e1, ...e2, ...extra]);
    const labels = topLabels(summaries);
    expect(labels).toHaveLength(8);
    expect(labels.slice(0, 3)).toEqual(['Food', 'CC bill', 'Cab']);
  });

  test('saving an unchanged carried opening keeps it carried', () => {
    const s2 = summarizeCycles([c1, c2], [...e1, ...e2])[1]!;
    expect(overrideAfterEdit(s2, -49300)).toBeNull();
    expect(overrideAfterEdit(s2, -60000)).toBe(-60000);
    const set = summarizeCycles([c1, { ...c2, openingOverride: -49300 as Paise }], [...e1, ...e2])[1]!;
    expect(overrideAfterEdit(set, -49300)).toBe(-49300);
  });

  test('parseSignedAmount', () => {
    expect(parseSignedAmount('-493')).toBe(-493);
    expect(parseSignedAmount('−1,234.50')).toBe(-1234.5);
    expect(parseSignedAmount('₹ 500')).toBe(500);
    expect(parseSignedAmount('')).toBeNull();
    expect(parseSignedAmount('abc')).toBeNull();
  });
});
