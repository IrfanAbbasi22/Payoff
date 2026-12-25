// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';

import { DepositDots } from '@/features/targets/components/DepositDots';
import { TargetRow } from '@/features/targets/components/TargetRow';
import { createTarget, listTargets, markPaid } from '@/features/targets/services/targetsService';
import { presetInput } from '@/features/targets/utils/targets';
import type { ServiceContext } from '@/lib/serviceContext';
import type { ISODate } from '@/types/domain';
import { openTestDatabase } from '../fixtures/testDb';

afterEach(cleanup);

/**
 * The happy path end to end, short of a browser: the real services on a real
 * SQLite database, then the list row and the dots rendered from the result.
 */
test('create the ₹50 weekly preset, mark 3 paid, and progress shows 3 of 52', async () => {
  const db = await openTestDatabase();
  let clock = new Date(2027, 0, 4, 9, 0);
  let n = 0;
  const ctx: ServiceContext = { db, now: () => clock, newId: () => `id-${++n}` };
  try {
    const id = await createTarget(ctx, presetInput('weekly50', '2027-01-04' as ISODate));
    for (const [week, day] of [
      [1, 4],
      [2, 11],
      [3, 18],
    ] as const) {
      clock = new Date(2027, 0, day, 9, 0);
      await markPaid(ctx, id, week);
    }
    const s = (await listTargets(ctx)).items.find((x) => x.target.id === id)!;
    expect(s).toMatchObject({ paidCount: 3, count: 52, saved: 30_000, behind: 0, streak: 3 });

    render(
      <>
        <TargetRow s={s} />
        <DepositDots periods={s.periods} frequency="weekly" />
      </>,
    );
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('3 of 52 deposits paid');
    expect(screen.getByText('₹300 saved of ₹68,900')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
    expect(screen.getByText('Next ₹200 on 25 Jan')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toMatch(/\/targets\/item\/?\?id=id-1$/);
  } finally {
    db.close();
  }
});
