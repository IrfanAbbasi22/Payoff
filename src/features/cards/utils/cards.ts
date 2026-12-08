import type { CardSummary, CardsSummary, CreditCard } from '@/types/cards';
import { formatINR } from '@/utils/format';

export function summarizeCard(card: CreditCard): CardSummary {
  return {
    card,
    available: Math.max(0, card.limit - card.outstanding),
    overLimit: Math.max(0, card.outstanding - card.limit),
    used: Math.min(1, card.outstanding / card.limit),
  };
}

export function summarizeCards(cards: CreditCard[]): CardsSummary {
  const items = cards.map(summarizeCard);
  return items.reduce(
    (s, i) => ({
      ...s,
      limit: s.limit + i.card.limit,
      outstanding: s.outstanding + i.card.outstanding,
      available: s.available + i.available,
      overLimit: s.overLimit + i.overLimit,
    }),
    { limit: 0, outstanding: 0, available: 0, overLimit: 0, items },
  );
}

/** The live line in the form: "₹75,000 available" or "Over limit by ₹2,000". */
export function availableLine(limit: number, outstanding: number): string {
  return outstanding > limit ? `Over limit by ${formatINR(outstanding - limit)}` : `${formatINR(limit - outstanding)} available`;
}
