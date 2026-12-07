import { balanceOf, historyItems, summarizeSavings } from '@/features/savings/utils/savings';
import type { MoneyEntry, Person, Place } from '@/types/savings';
import type { ISODate, Paise } from '@/types/domain';

const stamp = (n: number) => `2026-12-0${Math.min(n, 9)}T00:00:${String(n).padStart(2, '0')}.000Z`;
const person = (id: string, name: string, n: number): Person => ({ id, name, createdAt: stamp(n), updatedAt: stamp(n) });
const place = (id: string, name: string, n: number): Place => ({ id, name, createdAt: stamp(n), updatedAt: stamp(n) });

let seq = 0;
const entry = (personId: string, placeId: string, kind: 'in' | 'out', paise: number, over: Partial<MoneyEntry> = {}): MoneyEntry => {
  seq++;
  return {
    id: `e${seq}`,
    personId,
    placeId,
    kind,
    entryDate: '2026-12-01' as ISODate,
    amount: paise as Paise,
    note: null,
    moveId: null,
    createdAt: `2026-12-07T10:00:${String(seq).padStart(2, '0')}.000Z`,
    updatedAt: `2026-12-07T10:00:${String(seq).padStart(2, '0')}.000Z`,
    ...over,
  };
};
const moveOf = (from: [string, string], to: [string, string], paise: number, date = '2026-12-05'): MoneyEntry[] => {
  const moveId = `m${++seq}`;
  return [
    entry(from[0], from[1], 'out', paise, { moveId, entryDate: date as ISODate }),
    entry(to[0], to[1], 'in', paise, { moveId, entryDate: date as ISODate }),
  ];
};

const people = [person('dady', 'Dady', 1), person('irfan', 'Irfan', 2)];
const places = [place('locker', 'Locker', 1), place('wallet', 'Wallet', 2)];
const base = () => [entry('dady', 'locker', 'in', 500000), entry('dady', 'wallet', 'in', 1500000), entry('irfan', 'wallet', 'in', 200000)];

const holdings = (list: { item: { name: string }; balance: number }[]) => list.map((h) => [h.item.name, h.balance]);

describe('savings calculations', () => {
  test('reference figures', () => {
    const s = summarizeSavings(people, places, base());
    expect(s.total).toBe(2200000);
    const dady = s.byPerson.find((p) => p.person.id === 'dady')!;
    expect(dady.total).toBe(2000000);
    expect(holdings(dady.places)).toEqual([
      ['Locker', 500000],
      ['Wallet', 1500000],
    ]);
    const wallet = s.byPlace.find((p) => p.place.id === 'wallet')!;
    expect(wallet.total).toBe(1700000);
    expect(holdings(wallet.people)).toEqual([
      ['Dady', 1500000],
      ['Irfan', 200000],
    ]);
    expect(s.byPerson.map((p) => p.person.name)).toEqual(['Dady', 'Irfan']);
  });

  test('move within a person', () => {
    const s = summarizeSavings(people, places, [...base(), ...moveOf(['dady', 'wallet'], ['dady', 'locker'], 300000)]);
    const dady = s.byPerson.find((p) => p.person.id === 'dady')!;
    expect(holdings(dady.places)).toEqual([
      ['Locker', 800000],
      ['Wallet', 1200000],
    ]);
    expect(dady.total).toBe(2000000);
  });

  test('move between people', () => {
    const s = summarizeSavings(people, places, [...base(), ...moveOf(['dady', 'wallet'], ['irfan', 'wallet'], 500000)]);
    expect(s.byPerson.map((p) => p.total)).toEqual([1500000, 700000]);
    expect(s.total).toBe(2200000);
  });

  test('zero balances hidden', () => {
    const s = summarizeSavings(people, places, [...base(), entry('dady', 'locker', 'out', 500000)]);
    expect(holdings(s.byPerson[0]!.places)).toEqual([['Wallet', 1500000]]);
    const locker = s.byPlace.find((p) => p.place.id === 'locker')!;
    expect(locker).toMatchObject({ total: 0, people: [] });
  });

  test('balanceOf excludes ids', () => {
    const entries = base();
    expect(balanceOf(entries, 'dady', 'wallet')).toBe(1500000);
    expect(balanceOf(entries, 'dady', 'wallet', new Set([entries[1]!.id]))).toBe(0);
  });

  test('history pairs moves and sorts newest first', () => {
    const moved = moveOf(['dady', 'wallet'], ['irfan', 'locker'], 100000, '2026-12-06');
    const entries = [...base(), ...moved, entry('dady', 'locker', 'out', 1000, { entryDate: '2026-12-03' as ISODate })];
    const dady = historyItems(entries, { personId: 'dady' });
    expect(dady.map((h) => h.kind)).toEqual(['move', 'out', 'in', 'in']);
    const first = dady[0]!;
    expect(first.kind === 'move' && first.from.personId === 'dady' && first.to.personId === 'irfan').toBe(true);
    expect(historyItems(entries, { personId: 'irfan' })[0]!.kind).toBe('move');
    expect(historyItems(entries, { placeId: 'locker' }).map((h) => h.kind)).toEqual(['move', 'out', 'in']);
  });
});
