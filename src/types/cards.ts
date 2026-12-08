import type { ISODate, Paise } from './domain';

/**
 * Credit cards: each card's limit and what's outstanding on it now, typed in
 * by the user from the bank's app. Available is always worked out.
 */
export interface CreditCard {
  id: string;
  name: string;
  limit: Paise;
  outstanding: Paise;
  /** The day the outstanding figure was last entered. */
  outstandingOn: ISODate;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardSummary {
  card: CreditCard;
  /** What can still be spent; never below zero. */
  available: number;
  /** How far the outstanding is past the limit; zero when within it. */
  overLimit: number;
  /** Share of the limit used, 0..1, for the bar. */
  used: number;
}

export interface CardsSummary {
  limit: number;
  outstanding: number;
  /** The sum of each card's available amount: one card over its limit doesn't eat into the others. */
  available: number;
  overLimit: number;
  /** In the order the cards were added. */
  items: CardSummary[];
}

export interface CardsState {
  cards: CreditCard[];
  summary: CardsSummary;
}
