import type { HistoryItem, Holding, MoneyEntry, Person, Place, SavingsSummary } from '@/types/savings';

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byCreated = <T extends { createdAt: string; id: string }>(a: T, b: T) => byText(a.createdAt, b.createdAt) || byText(a.id, b.id);
const signed = (e: MoneyEntry) => (e.kind === 'in' ? e.amount : -e.amount);

/** Money a person has in a place, from every entry regardless of date. `excludeIds` leaves out entries being edited. */
export function balanceOf(entries: readonly MoneyEntry[], personId: string, placeId: string, excludeIds?: ReadonlySet<string>): number {
  let sum = 0;
  for (const e of entries) if (e.personId === personId && e.placeId === placeId && !excludeIds?.has(e.id)) sum += signed(e);
  return sum;
}

/** Totals for everyone, per person (with their places) and per place (with whose money is in it). */
export function summarizeSavings(people: readonly Person[], places: readonly Place[], entries: readonly MoneyEntry[]): SavingsSummary {
  const cell = new Map<string, number>(); // `${personId}\u0000${placeId}` -> balance
  let total = 0;
  for (const e of entries) {
    const key = `${e.personId}\u0000${e.placeId}`;
    cell.set(key, (cell.get(key) ?? 0) + signed(e));
    total += signed(e);
  }
  const orderedPeople = [...people].sort(byCreated);
  const orderedPlaces = [...places].sort(byCreated);
  const balance = (personId: string, placeId: string) => cell.get(`${personId}\u0000${placeId}`) ?? 0;

  const byPerson = orderedPeople.map((person) => {
    const held: Holding<Place>[] = orderedPlaces.map((place) => ({ item: place, balance: balance(person.id, place.id) })).filter((h) => h.balance !== 0);
    return { person, total: held.reduce((s, h) => s + h.balance, 0), places: held };
  });
  const byPlace = orderedPlaces.map((place) => {
    const held: Holding<Person>[] = orderedPeople.map((person) => ({ item: person, balance: balance(person.id, place.id) })).filter((h) => h.balance !== 0);
    return { place, total: held.reduce((s, h) => s + h.balance, 0), people: held };
  });
  return { total, byPerson, byPlace };
}

/**
 * History for a person or a place, newest first. The two halves of a move
 * become one item, shown if either half matches.
 */
export function historyItems(entries: readonly MoneyEntry[], filter: { personId?: string; placeId?: string }): HistoryItem[] {
  const matches = (e: MoneyEntry) => (filter.personId === undefined || e.personId === filter.personId) && (filter.placeId === undefined || e.placeId === filter.placeId);
  const halves = new Map<string, MoneyEntry[]>();
  for (const e of entries) if (e.moveId) halves.set(e.moveId, [...(halves.get(e.moveId) ?? []), e]);

  const items: { item: HistoryItem; date: string; created: string }[] = [];
  const seenMoves = new Set<string>();
  for (const e of entries) {
    if (!matches(e)) continue;
    if (e.moveId) {
      if (seenMoves.has(e.moveId)) continue;
      seenMoves.add(e.moveId);
      const pair = halves.get(e.moveId) ?? [];
      const from = pair.find((x) => x.kind === 'out');
      const to = pair.find((x) => x.kind === 'in');
      if (from && to) {
        items.push({ item: { kind: 'move', from, to }, date: e.entryDate, created: e.createdAt });
        continue;
      }
    }
    items.push({ item: { kind: e.kind, entry: e }, date: e.entryDate, created: e.createdAt });
  }
  return items.sort((a, b) => byText(b.date, a.date) || byText(b.created, a.created)).map((x) => x.item);
}
