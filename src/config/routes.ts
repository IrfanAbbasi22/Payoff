/**
 * Every in-app URL. The site is a static export, so pages for one record take
 * the id as a query parameter (`/loan/?id=…`) instead of a path segment: there
 * is one HTML file per page, not per loan.
 */
type Params = Record<string, string | number | undefined | null>;

function withQuery(path: string, params?: Params): string {
  if (!params) return path;
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') search.set(k, String(v));
  const s = search.toString();
  return s ? `${path}?${s}` : path;
}

export const to = {
  dashboard: '/',
  loans: '/loans/',
  calendar: '/calendar/',
  payments: '/payments/',
  settings: '/settings/',
  more: '/more/',
  add: '/add/',
  simulator: '/simulator/',
  reports: '/reports/',
  newLoan: '/loan/new/',
  loan: (id: string) => withQuery('/loan/', { id }),
  editLoan: (id: string) => withQuery('/loan/edit/', { id }),
  schedule: (id: string) => withQuery('/loan/schedule/', { id }),
  closeLoan: (id: string, extra?: { amount?: string; date?: string }) => withQuery('/loan/close/', { id, ...extra }),
  correctLoan: (id: string, tab?: 'terms') => withQuery('/loan/correct/', { id, tab }),
  newPayment: (p?: { loanId?: string; seq?: number | string }) => withQuery('/payment/new/', p),
  payment: (id: string) => withQuery('/payment/', { id }),
  newPrepayment: (p?: { loanId?: string }) => withQuery('/prepayment/new/', p),
  prepayment: (id: string) => withQuery('/prepayment/', { id }),
  cashbook: '/cashbook/',
  newBusiness: '/cashbook/new/',
  business: (id: string) => withQuery('/cashbook/business/', { id }),
  cycle: (id: string) => withQuery('/cashbook/cycle/', { id }),
  newEntry: (p: { cycleId: string; kind: 'in' | 'out' }) => withQuery('/cashbook/entry/new/', p),
  entry: (id: string) => withQuery('/cashbook/entry/', { id }),
  savings: '/savings/',
  person: (id: string) => withQuery('/savings/person/', { id }),
  place: (id: string) => withQuery('/savings/place/', { id }),
  newMoney: (p: { kind: 'in' | 'out' | 'move'; personId?: string; placeId?: string }) => withQuery('/savings/entry/new/', p),
  money: (id: string) => withQuery('/savings/entry/', { id }),
  dues: '/dues/',
  newDue: (p: { direction: 'to_me' | 'by_me' }) => withQuery('/dues/new/', p),
  editDue: (id: string) => withQuery('/dues/edit/', { id }),
  due: (id: string) => withQuery('/dues/item/', { id }),
  newDuePayment: (p: { dueId: string }) => withQuery('/dues/payment/new/', p),
  duePayment: (id: string) => withQuery('/dues/payment/', { id }),
  cards: '/cards/',
  newCard: '/cards/new/',
  editCard: (id: string) => withQuery('/cards/edit/', { id }),
  targets: '/targets/',
  /** A new savings target, optionally filled in from a preset. */
  newTarget: (p?: { preset?: string }) => withQuery('/targets/new/', p),
  target: (id: string) => withQuery('/targets/item/', { id }),
  editTarget: (id: string) => withQuery('/targets/edit/', { id }),
  newPayout: (p: { targetId: string }) => withQuery('/targets/payout/new/', p),
  notes: '/notes/',
  /** A sticky note; with no id, a new one (created once it has words). */
  note: (id?: string) => withQuery('/notes/note/', { id }),
} as const;
