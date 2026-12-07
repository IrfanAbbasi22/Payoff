import { instalmentDates, recentNames, summarizeDue, summarizeDues } from '@/features/dues/utils/dues';
import type { Due, DuePayment } from '@/types/dues';
import type { ISODate, Paise } from '@/types/domain';

const d = (s: string) => s as ISODate;
let n = 0;
const due = (over: Partial<Due>): Due => ({
  id: `due${++n}`,
  direction: 'to_me',
  kind: 'one_time',
  personName: 'Sameer',
  title: 'Loan',
  startedOn: d('2026-12-01'),
  amount: null,
  dueOn: null,
  emi: null,
  firstDue: null,
  lastDue: null,
  priorReceived: 0,
  sources: [],
  settledOn: null,
  settleNote: null,
  notes: null,
  createdAt: `2026-12-07T10:00:${String(n).padStart(2, '0')}.000Z`,
  updatedAt: `2026-12-07T10:00:${String(n).padStart(2, '0')}.000Z`,
  ...over,
});
const pay = (dueId: string, paise: number, paidOn = '2026-12-07'): DuePayment => ({
  id: `p${++n}`,
  dueId,
  paidOn: d(paidOn),
  amount: paise as Paise,
  note: null,
  createdAt: `2026-12-07T11:00:${String(n).padStart(2, '0')}.000Z`,
  updatedAt: `2026-12-07T11:00:${String(n).padStart(2, '0')}.000Z`,
});
const mobile = (over: Partial<Due> = {}) =>
  due({ kind: 'instalments', title: 'Mobile', emi: 200000 as Paise, firstDue: d('2027-01-05'), lastDue: d('2027-12-05'), ...over });
const loan = (over: Partial<Due> = {}) => due({ amount: 5000000 as Paise, dueOn: d('2027-01-15'), ...over });

describe('dues calculations', () => {
  test('instalment dates', () => {
    const dates = instalmentDates(d('2027-01-05'), d('2027-12-05'));
    expect(dates).toHaveLength(12);
    expect(dates[11]).toBe('2027-12-05');
    expect(instalmentDates(d('2027-01-31'), d('2027-04-30'))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(() => instalmentDates(d('2027-05-05'), d('2027-04-05'))).toThrow(RangeError);
  });

  test('new instalments', () => {
    const m = mobile();
    const s = summarizeDue(m, [pay(m.id, 500000)], [], d('2026-12-07'));
    expect(s).toMatchObject({ total: 2400000, paid: 500000, left: 1900000, receivedCount: 2, emiCount: 12, nextDue: { date: '2027-03-05', amount: 100000 } });
    expect(s.schedule.slice(0, 4).map((e) => e.status)).toEqual(['paid', 'paid', 'partial', 'pending']);
    expect(s.schedule[2]!.paid).toBe(100000);
    expect(s.status).toBe('upcoming');
  });

  test('running instalments', () => {
    const r = mobile({ priorReceived: 6, lastDue: d('2027-06-05') });
    const s = summarizeDue(r, [], [], d('2026-12-07'));
    expect(s).toMatchObject({ emiCount: 12, total: 2400000, paid: 1200000, left: 1200000, receivedCount: 6 });
    expect(s.schedule[0]!.number).toBe(7);
    expect(s.schedule).toHaveLength(6);
  });

  test('overdue EMI', () => {
    const m = mobile();
    const s = summarizeDue(m, [pay(m.id, 200000, '2027-01-05')], [], d('2027-02-10'));
    expect(s.status).toBe('overdue');
    expect(s.schedule[1]!.status).toBe('overdue');
    expect(s.daysLeft).toBe(-5);
  });

  test('one time', () => {
    const l = loan();
    expect(summarizeDue(l, [], [], d('2026-12-07'))).toMatchObject({ daysLeft: 39, status: 'upcoming', total: 5000000, left: 5000000, schedule: [] });
    expect(summarizeDue(l, [], [], d('2027-01-15')).status).toBe('due_today');
    expect(summarizeDue(l, [pay(l.id, 1000000)], [], d('2026-12-07')).left).toBe(4000000);
  });

  test('settled', () => {
    const l = loan({ settledOn: d('2026-12-07'), settleNote: 'Forgiven' });
    const s = summarizeDue(l, [pay(l.id, 1000000)], [], d('2026-12-07'));
    expect(s).toMatchObject({ status: 'settled', left: 0, forgiven: 4000000, paid: 1000000 });
    const all = summarizeDues([l], [pay(l.id, 1000000)], [], d('2026-12-07'));
    expect(all.settled).toHaveLength(1);
    expect(all.toMe).toMatchObject({ left: 0, total: 0, items: [] });

    const full = loan();
    expect(summarizeDue(full, [pay(full.id, 5000000)], [], d('2026-12-07'))).toMatchObject({ status: 'settled', left: 0, forgiven: 0 });
  });

  test('recentNames: newest first, no repeats', () => {
    const list = [loan({ personName: 'Sameer' }), loan({ personName: 'Ravi' }), loan({ personName: 'Sameer' })];
    expect(recentNames(list)).toEqual(['Sameer', 'Ravi']);
    expect(recentNames(list, 1)).toEqual(['Sameer']);
  });

  test('groups and ordering', () => {
    const later = loan({ dueOn: d('2027-03-01') });
    const overdue = loan({ dueOn: d('2026-12-01') });
    const mine = due({ direction: 'by_me', amount: 300000 as Paise, dueOn: d('2026-12-20') });
    const s = summarizeDues([later, mine, overdue], [], [], d('2026-12-07'));
    expect(s.toMe.items.map((i) => i.due.id)).toEqual([overdue.id, later.id]);
    expect(s.toMe).toMatchObject({ total: 10000000, left: 10000000 });
    expect(s.byMe.items.map((i) => i.due.id)).toEqual([mine.id]);
    expect(s.byMe.left).toBe(300000);
  });
});
