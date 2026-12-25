import {
  buildSchedule,
  clearsBy,
  countUntil,
  goalOptions,
  goalPlan,
  MAX_TARGET_PERIODS,
  periodDate,
  planAmounts,
  planTotal,
  previewPlan,
  summarizeTarget,
  validatePlan,
} from '@/lib/engine/targets';
import type { ISODate } from '@/types/domain';
import type { MissedRule, Target, TargetDeposit, TargetPause, TargetPlan } from '@/types/targets';

const d = (s: string) => s as ISODate;
const rs = (rupees: number) => rupees * 100;

const weekly50: TargetPlan = { kind: 'step_up', frequency: 'weekly', startDate: d('2027-01-04'), count: 52, startAmount: rs(50), step: rs(50), goalTotal: null };
const monthly5000: TargetPlan = { kind: 'step_up', frequency: 'monthly', startDate: d('2027-01-10'), count: 12, startAmount: rs(5000), step: rs(600), goalTotal: null };

const target = (plan: TargetPlan, over: Partial<Target> = {}): Target => ({
  ...plan,
  id: 't1',
  name: 'Challenge',
  accountLabel: null,
  allocDueId: null,
  allocLoanId: null,
  color: 'blue',
  icon: 'flag',
  missedRule: 'carry',
  notes: null,
  archivedOn: null,
  createdAt: '2027-01-01T00:00:00.000Z',
  updatedAt: '2027-01-01T00:00:00.000Z',
  ...over,
});

const paid = (seq: number, planned: number, amount = planned, paidOn = '2027-01-04'): TargetDeposit => ({
  id: `t1#${seq}`,
  targetId: 't1',
  seq,
  kind: 'period',
  planned,
  amount,
  paidOn: d(paidOn),
  source: null,
  note: null,
  createdAt: `2027-01-0${Math.min(9, seq)}T00:00:00.000Z`,
  updatedAt: '2027-01-01T00:00:00.000Z',
});
const missed = (seq: number, planned: number): TargetDeposit => ({ ...paid(seq, planned, 0), kind: 'missed' });
const skipped = (seq: number, planned: number): TargetDeposit => ({ ...paid(seq, planned, 0), kind: 'skipped' });

const schedule = (plan: TargetPlan, rule: MissedRule, deposits: TargetDeposit[] = [], pauses: TargetPause[] = [], asOf = '2027-01-01') =>
  buildSchedule({ plan, missedRule: rule, deposits, pauses, asOf: d(asOf) });

describe('target types', () => {
  it('₹50 + ₹50 a week for 52 weeks makes ₹68,900, with ₹17,550 by week 26', () => {
    expect(planTotal(weekly50)).toBe(rs(68_900));
    const periods = schedule(weekly50, 'carry');
    expect(periods).toHaveLength(52);
    expect(periods[25]!.plannedRunning).toBe(rs(17_550));
    expect(periods[51]!.planned).toBe(rs(2_600));
  });

  it('₹5,000 + ₹600 a month for 12 months makes ₹99,600, not a rounded ₹1,00,000', () => {
    expect(planTotal(monthly5000)).toBe(rs(99_600));
    expect(planAmounts(monthly5000).at(-1)).toBe(rs(11_600));
  });

  it('flat saves the same every period', () => {
    expect(planAmounts({ ...monthly5000, kind: 'flat', step: 0 })).toEqual(Array(12).fill(rs(5000)));
  });

  it('step down starts high and decreases', () => {
    const plan: TargetPlan = { ...monthly5000, kind: 'step_down', startAmount: rs(10_000), step: -rs(500) };
    expect(planAmounts(plan).slice(0, 3)).toEqual([rs(10_000), rs(9_500), rs(9_000)]);
    expect(planTotal(plan)).toBe(rs(120_000 - 500 * 66));
  });
});

describe('goal first', () => {
  it('₹1,00,000 in 12 months flat is ₹8,334 a month, with the last month adjusted to make it exact', () => {
    const { flat } = goalOptions(rs(100_000), 12);
    expect(flat).toEqual({ startAmount: rs(8_334), step: 0, last: rs(8_326) });
    const plan = goalPlan({ frequency: 'monthly', startDate: d('2027-01-01'), count: 12, goalTotal: rs(100_000) }, flat);
    const amounts = planAmounts(plan);
    expect(amounts.slice(0, 11).every((a) => a === rs(8_334))).toBe(true);
    expect(amounts[11]).toBe(rs(8_326));
    expect(planTotal(plan)).toBe(rs(100_000));
  });

  it('offers a step-up plan that also adds up exactly', () => {
    const { stepUp, stepUpStart } = goalOptions(rs(100_000), 12);
    expect(stepUpStart).toBe(rs(4_100));
    expect(stepUp).not.toBeNull();
    expect(stepUp!.step % 100).toBe(0);
    const plan = goalPlan({ frequency: 'monthly', startDate: d('2027-01-01'), count: 12, goalTotal: rs(100_000) }, stepUp!);
    expect(planTotal(plan)).toBe(rs(100_000));
    expect(planAmounts(plan).at(-1)).toBe(stepUp!.last);
  });

  it('has no step-up plan when the first deposit already overshoots', () => {
    expect(goalOptions(rs(12_000), 12, rs(2_000)).stepUp).toBeNull();
  });
});

describe('dates', () => {
  it('a 31st start falls back to the last day of shorter months, and returns to the 31st', () => {
    const start = d('2027-01-31');
    expect([1, 2, 3, 4].map((s) => periodDate(start, 'monthly', s))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(periodDate(d('2028-01-31'), 'monthly', 2)).toBe('2028-02-29');
  });

  it('weekly adds 7 days across month and year ends', () => {
    expect(periodDate(d('2026-12-28'), 'weekly', 2)).toBe('2027-01-04');
  });

  it('counts the deposits up to an end date', () => {
    expect(countUntil(d('2027-01-04'), 'weekly', d('2027-12-27'))).toBe(52);
    expect(countUntil(d('2027-01-31'), 'monthly', d('2027-12-31'))).toBe(12);
    expect(countUntil(d('2027-01-31'), 'monthly', d('2027-12-30'))).toBe(11);
    expect(countUntil(d('2027-01-31'), 'monthly', d('2027-01-01'))).toBe(0);
  });
});

describe('missed periods', () => {
  it('carry forward adds the missed amount to the next period', () => {
    const periods = schedule(weekly50, 'carry', [paid(1, rs(50)), missed(2, rs(100))]);
    expect(periods[1]!.status).toBe('missed');
    expect(periods[2]!.planned).toBe(rs(150 + 100));
    expect(periods[3]!.planned).toBe(rs(200));
    expect(periods.at(-1)!.plannedRunning).toBe(rs(68_900));
  });

  it('carry forward skips over periods recorded before the miss', () => {
    const early = { ...paid(3, rs(150)), updatedAt: '2026-12-31T00:00:00.000Z' };
    const periods = schedule(weekly50, 'carry', [missed(2, rs(100)), early]);
    expect(periods[2]!.planned).toBe(rs(150));
    expect(periods[3]!.planned).toBe(rs(200 + 100));
  });

  it('a period recorded after the miss keeps the carried amount, and it is not carried again', () => {
    const later = { ...paid(3, rs(250)), updatedAt: '2027-01-02T00:00:00.000Z' };
    const periods = schedule(weekly50, 'carry', [missed(2, rs(100)), later]);
    expect(periods[2]!.planned).toBe(rs(250));
    expect(periods[3]!.planned).toBe(rs(200));
    expect(periods.at(-1)!.plannedRunning).toBe(rs(68_900));
  });

  it('spread shares the missed amount over the remaining periods and keeps the total', () => {
    const periods = schedule(weekly50, 'spread', [paid(1, rs(50)), missed(2, rs(100))]);
    const shares = periods.slice(2).map((p, i) => p.planned - rs(50) * (i + 3));
    expect(shares.reduce((s, x) => s + x, 0)).toBe(rs(100));
    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(50);
    expect(periods.at(-1)!.plannedRunning).toBe(rs(68_900));
  });

  it('skip drops the missed amount', () => {
    const periods = schedule(weekly50, 'skip', [missed(2, rs(100))]);
    expect(periods[2]!.planned).toBe(rs(150));
    expect(periods.at(-1)!.plannedRunning).toBe(rs(68_800));
  });

  it('a skipped period is dropped whatever the rule', () => {
    const periods = schedule(weekly50, 'carry', [skipped(2, rs(100))]);
    expect(periods[2]!.planned).toBe(rs(150));
    expect(periods[1]!.status).toBe('skipped');
  });

  it('a recorded period keeps the planned amount it was recorded with', () => {
    const periods = schedule({ ...weekly50, step: rs(10) }, 'carry', [paid(1, rs(50)), paid(2, rs(100))]);
    expect(periods[1]!.planned).toBe(rs(100));
    expect(periods[2]!.planned).toBe(rs(70));
  });

  it('a short payment is part paid', () => {
    expect(schedule(weekly50, 'carry', [paid(1, rs(50), rs(30))])[0]!.status).toBe('partial');
  });
});

describe('pause and resume', () => {
  const pause = (pausedOn: string, resumedOn: string | null): TargetPause => ({
    id: 'p1',
    targetId: 't1',
    pausedOn: d(pausedOn),
    resumedOn: resumedOn ? d(resumedOn) : null,
    createdAt: '',
    updatedAt: '',
  });

  it('a 2-week pause moves the end date 2 weeks and leaves paid rows alone', () => {
    const deposits = [paid(1, rs(50), rs(50), '2027-01-04'), paid(2, rs(100), rs(100), '2027-01-11')];
    const before = schedule(weekly50, 'carry', deposits, [], '2027-02-01');
    const after = schedule(weekly50, 'carry', deposits, [pause('2027-01-12', '2027-01-26')], '2027-02-01');
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[2]!.dueDate).toBe('2027-02-01');
    expect(after.at(-1)!.dueDate).toBe('2028-01-10');
    expect(before.at(-1)!.dueDate).toBe('2027-12-27');
    expect(after.map((p) => p.planned)).toEqual(before.map((p) => p.planned));
  });

  it('nothing falls due while still paused', () => {
    const periods = schedule(weekly50, 'carry', [], [pause('2027-01-12', null)], '2027-03-01');
    expect(periods.filter((p) => p.pastDue).map((p) => p.seq)).toEqual([1, 2]);
    expect(periods[2]!.dueDate >= '2027-03-01').toBe(true);
  });
});

describe('summary', () => {
  it('works out saved, behind, streak and the projected date', () => {
    const t = target(weekly50);
    const deposits = [paid(1, rs(50)), paid(2, rs(100)), paid(3, rs(150))];
    const s = summarizeTarget(t, deposits, [], [], d('2027-01-25'));
    expect(s.saved).toBe(rs(300));
    expect(s.plannedToDate).toBe(rs(50 + 100 + 150 + 200));
    expect(s.behind).toBe(rs(200));
    expect(s.streak).toBe(3);
    expect(s.paidCount).toBe(3);
    expect(s.next!.seq).toBe(4);
    expect(s.projectedDate).toBe('2027-12-27');
    expect(s.status).toBe('active');
  });

  it('counts the streak back from the latest period due, ignoring one due today', () => {
    const s = summarizeTarget(target(weekly50), [paid(1, rs(50)), paid(2, rs(100)), paid(3, rs(150))], [], [], d('2027-02-01'));
    expect(s.streak).toBe(0);
    const today = summarizeTarget(target(weekly50), [paid(1, rs(50)), paid(2, rs(100)), paid(3, rs(150))], [], [], d('2027-01-18'));
    expect(today.streak).toBe(3);
  });

  it('extras count as saved and bring the projected date forward', () => {
    const extra: TargetDeposit = { ...paid(1, 0, rs(10_000)), id: 'x1', seq: null, kind: 'extra', planned: null, source: 'Bonus' };
    const s = summarizeTarget(target(weekly50), [extra], [], [], d('2027-01-01'));
    expect(s.saved).toBe(rs(10_000));
    expect(s.extras).toHaveLength(1);
    expect(s.projectedDate! < '2027-12-27').toBe(true);
  });

  it('tells when the plan can no longer reach the total', () => {
    const s = summarizeTarget(target(weekly50, { missedRule: 'skip' }), [missed(2, rs(100))], [], [], d('2027-01-01'));
    expect(s.projectedDate).toBeNull();
    expect(s.shortBy).toBe(rs(100));
  });

  it('works out when the target clears a debt', () => {
    const s = summarizeTarget(target(monthly5000), [paid(1, rs(5000))], [], [], d('2027-01-10'));
    expect(clearsBy(s, rs(5000), d('2027-01-10'))).toBe('2027-01-10');
    expect(clearsBy(s, rs(5000 + 5600 + 6200), d('2027-01-10'))).toBe('2027-03-10');
  });

  it('is paused while a pause is open and completed when every period is recorded', () => {
    const t = target({ ...monthly5000, count: 2 });
    expect(summarizeTarget(t, [], [{ id: 'p', targetId: 't1', pausedOn: d('2027-01-05'), resumedOn: null, createdAt: '', updatedAt: '' }], [], d('2027-01-06')).status).toBe('paused');
    expect(summarizeTarget(t, [paid(1, rs(5000)), paid(2, rs(5600))], [], [], d('2027-03-01')).status).toBe('completed');
  });
});

describe('validation and preview', () => {
  it('refuses bad plans', () => {
    expect(validatePlan({ ...weekly50, count: MAX_TARGET_PERIODS + 1 }).count).toMatch(/520/);
    expect(validatePlan({ ...weekly50, count: 0 }).count).toBeTruthy();
    expect(validatePlan({ ...weekly50, startAmount: 0 }).startAmount).toBeTruthy();
    expect(validatePlan({ ...weekly50, step: -1 }).step).toBeTruthy();
    expect(validatePlan({ ...weekly50, kind: 'step_down', step: 100 }).step).toBeTruthy();
    expect(validatePlan({ ...monthly5000, kind: 'step_down', step: -rs(1000) }).step).toMatch(/zero or less/);
    expect(validatePlan({ ...weekly50, kind: 'goal', goalTotal: null }).goalTotal).toBeTruthy();
    expect(validatePlan(weekly50)).toEqual({});
  });

  it('previews totals, months and the monthly cap', () => {
    const p = previewPlan(monthly5000, rs(10_000));
    expect(p.total).toBe(rs(99_600));
    expect(p.first).toBe(rs(5000));
    expect(p.last).toBe(rs(11_600));
    expect(p.quarters).toHaveLength(4);
    expect(p.quarters[0]).toEqual({ from: '2027-01', to: '2027-03', min: rs(5000), max: rs(6200) });
    expect(p.overCap.map((m) => m.month)).toEqual(['2027-10', '2027-11', '2027-12']);
    expect(previewPlan(weekly50).months[0]).toEqual({ month: '2027-01', total: rs(50 + 100 + 150 + 200) });
  });
});
