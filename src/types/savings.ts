import type { ISODate, Paise } from './domain';

/**
 * Savings: money kept in places (Locker, Wallet, Bank), grouped by whose money
 * it is (Irfan, Dady…). Places are shared by everyone, so a place can hold
 * several people's money. Every balance is worked out from entries.
 */
export interface Person {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Place {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface MoneyEntry {
  id: string;
  personId: string;
  placeId: string;
  kind: 'in' | 'out';
  entryDate: ISODate;
  amount: Paise;
  note: string | null;
  /** The two halves of a move (an 'out' and an 'in') share this id. */
  moveId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Holding<T> {
  item: T;
  balance: number;
}

export interface PersonSummary {
  person: Person;
  total: number;
  /** Places holding this person's money; zero balances left out. */
  places: Holding<Place>[];
}

export interface PlaceSummary {
  place: Place;
  total: number;
  /** Whose money is in this place; zero balances left out. */
  people: Holding<Person>[];
}

export interface SavingsSummary {
  total: number;
  byPerson: PersonSummary[];
  byPlace: PlaceSummary[];
}

/** A line of history: a plain entry, or a move with both its halves. */
export type HistoryItem = { kind: 'in' | 'out'; entry: MoneyEntry } | { kind: 'move'; from: MoneyEntry; to: MoneyEntry };

export interface SavingsState {
  people: Person[];
  places: Place[];
  entries: MoneyEntry[];
  summary: SavingsSummary;
}
