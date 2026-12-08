import { availableLine, summarizeCard, summarizeCards } from '@/features/cards/utils/cards';
import type { CreditCard } from '@/types/cards';
import type { ISODate, Paise } from '@/types/domain';

let n = 0;
const card = (over: Partial<CreditCard>): CreditCard => ({
  id: `card${++n}`,
  name: 'Card',
  limit: 10000000 as Paise,
  outstanding: 0 as Paise,
  outstandingOn: '2026-12-08' as ISODate,
  notes: null,
  createdAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-08T10:00:00.000Z',
  ...over,
});

const hdfc = card({ name: 'HDFC', limit: 10000000 as Paise, outstanding: 2500000 as Paise });
const icici = card({ name: 'ICICI', limit: 5000000 as Paise, outstanding: 5200000 as Paise });

describe('credit cards', () => {
  test('reference figures', () => {
    const s = summarizeCards([hdfc, icici]);
    expect(s).toMatchObject({ limit: 15000000, outstanding: 7700000, available: 7500000, overLimit: 200000 });
    expect(s.items.map((i) => i.card.name)).toEqual(['HDFC', 'ICICI']);
  });

  test('over limit', () => {
    expect(summarizeCard(icici)).toMatchObject({ available: 0, overLimit: 200000, used: 1 });
    expect(summarizeCard(hdfc)).toMatchObject({ available: 7500000, overLimit: 0, used: 0.25 });
  });

  test('no cards', () => {
    expect(summarizeCards([])).toEqual({ limit: 0, outstanding: 0, available: 0, overLimit: 0, items: [] });
    expect(summarizeCard(card({ outstanding: 0 as Paise }))).toMatchObject({ used: 0, available: 10000000, overLimit: 0 });
  });

  test('available line', () => {
    expect(availableLine(10000000, 2500000)).toBe('₹75,000 available');
    expect(availableLine(5000000, 5200000)).toBe('Over limit by ₹2,000');
  });
});
