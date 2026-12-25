// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import { DepositDots } from '@/features/targets/components/DepositDots';
import { ScheduleTable } from '@/features/targets/components/ScheduleTable';
import { useOptimisticTarget } from '@/features/targets/hooks/useOptimisticTarget';
import type { ISODate } from '@/types/domain';
import type { Target, TargetDeposit } from '@/types/targets';

afterEach(cleanup);

const asOf = '2027-01-04' as ISODate;
const target: Target = {
  id: 't1',
  name: 'Challenge',
  kind: 'step_up',
  frequency: 'weekly',
  startDate: asOf,
  count: 52,
  startAmount: 5000,
  step: 5000,
  goalTotal: null,
  missedRule: 'carry',
  accountLabel: null,
  allocDueId: null,
  allocLoanId: null,
  color: 'yellow',
  icon: 'flag',
  notes: null,
  archivedOn: null,
  createdAt: '',
  updatedAt: '',
};

/** The detail page's Mark paid in miniature: the store is local state, and the save is controlled by the test. */
function Harness({ save, onError }: { save: (seq: number, commit: (d: TargetDeposit) => void) => Promise<void>; onError: (e: unknown) => void }) {
  const [deposits, setDeposits] = useState<TargetDeposit[]>([]);
  const { summary, saving, markPaid } = useOptimisticTarget({
    target,
    deposits,
    pauses: [],
    payouts: [],
    asOf,
    save: (seq) => save(seq, (d) => setDeposits((list) => [...list, d])),
    onError,
  });
  return (
    <>
      <DepositDots periods={summary.periods} frequency="weekly" />
      <button type="button" disabled={!summary.next || saving.has(summary.next.seq)} onClick={() => void markPaid(summary.next!.seq)}>
        Mark paid
      </button>
    </>
  );
}

const dots = () => screen.getByRole('img').getAttribute('aria-label');
const realDeposit = (seq: number): TargetDeposit => ({
  id: `t1#${seq}`,
  targetId: 't1',
  seq,
  kind: 'period',
  planned: 5000 * seq,
  amount: 5000 * seq,
  paidOn: asOf,
  source: null,
  note: null,
  createdAt: '',
  updatedAt: '',
});

describe('mark paid', () => {
  it('shows the deposit paid before the save finishes, and keeps it once saved', async () => {
    let finish!: () => void;
    const save = vi.fn((seq: number, commit: (d: TargetDeposit) => void) => new Promise<void>((resolve) => (finish = () => (commit(realDeposit(seq)), resolve()))));
    render(<Harness save={save} onError={vi.fn()} />);
    expect(dots()).toBe('0 of 52 deposits paid');
    fireEvent.click(screen.getByRole('button', { name: 'Mark paid' }));
    expect(dots()).toBe('1 of 52 deposits paid');
    expect(save).toHaveBeenCalledWith(1, expect.any(Function));
    await act(async () => finish());
    expect(dots()).toBe('1 of 52 deposits paid');
  });

  it('puts the deposit back and reports the error when the save fails', async () => {
    let fail!: () => void;
    const onError = vi.fn();
    render(<Harness save={() => new Promise<void>((_, reject) => (fail = () => reject(new Error('disk full'))))} onError={onError} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark paid' }));
    expect(dots()).toBe('1 of 52 deposits paid');
    await act(async () => fail());
    expect(dots()).toBe('0 of 52 deposits paid');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }));
  });
});

/** The schedule's own Mark paid buttons, wired the way the detail page wires them. */
function TableHarness({ save }: { save: (seq: number) => Promise<void> }) {
  const [deposits, setDeposits] = useState<TargetDeposit[]>([]);
  const { summary, saving, markPaid } = useOptimisticTarget({
    target,
    deposits,
    pauses: [],
    payouts: [],
    asOf,
    save: async (seq) => {
      await save(seq);
      setDeposits((list) => [...list, realDeposit(seq)]);
    },
    onError: () => {},
  });
  return <ScheduleTable periods={summary.periods} onOpen={() => {}} onPay={(seq) => void markPaid(seq)} saving={saving} />;
}

describe('mark paid from the schedule', () => {
  it('records that row today, without opening it, and the row stops offering it', async () => {
    const save = vi.fn(async () => {});
    render(<TableHarness save={save} />);
    expect(screen.getAllByRole('button', { name: /^Mark deposit \d+ paid/ })).toHaveLength(52);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mark deposit 3 paid: ₹150, today' })));
    expect(save).toHaveBeenCalledWith(3);
    expect(screen.queryByRole('button', { name: /^Mark deposit 3 paid/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Mark deposit \d+ paid/ })).toHaveLength(51);
    const row = screen.getByRole('button', { name: /^Deposit 3,/ }).closest('tr')!;
    expect(row.textContent).toContain('Paid');
    expect(row.textContent).toContain('₹150');
  });
});
