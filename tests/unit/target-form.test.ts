import { emptyFormValues, readTargetForm, toFormValues, type TargetFormValues } from '@/features/targets/utils/form';
import { presetInput } from '@/features/targets/utils/targets';
import { planTotal } from '@/lib/engine/targets';
import type { ISODate } from '@/types/domain';

const today = '2027-01-04' as ISODate;
const form = (over: Partial<TargetFormValues> = {}): TargetFormValues => ({ ...emptyFormValues(today), name: 'Phone', startAmount: '50', step: '50', ...over });

describe('target form', () => {
  it('turns a valid form into a target in paise', () => {
    const r = readTargetForm(form());
    expect(r.errors).toEqual({});
    expect(r.input).toMatchObject({ name: 'Phone', kind: 'step_up', frequency: 'weekly', count: 52, startAmount: 5000, step: 5000, goalTotal: null });
    expect(planTotal(r.plan!)).toBe(6_890_000);
  });

  it('asks for positive amounts', () => {
    expect(readTargetForm(form({ startAmount: '0' })).errors.startAmount).toBeTruthy();
    expect(readTargetForm(form({ startAmount: 'abc' })).errors.startAmount).toBeTruthy();
    expect(readTargetForm(form({ step: '-5' })).errors.step).toBeTruthy();
    expect(readTargetForm(form({ name: ' ' })).errors.name).toBe('Give it a name');
  });

  it('needs the end after the start, and at most 520 deposits', () => {
    expect(readTargetForm(form({ endMode: 'date', endDate: '2027-01-04' })).errors.endDate).toBe('The end must be after the start');
    expect(readTargetForm(form({ endMode: 'date', endDate: '2040-01-04' })).errors.endDate).toMatch(/520/);
    expect(readTargetForm(form({ count: '521' })).errors.count).toMatch(/520/);
    expect(readTargetForm(form({ count: '0' })).errors.count).toBeTruthy();
    const byDate = readTargetForm(form({ endMode: 'date', endDate: '2027-12-27' }));
    expect(byDate.input?.count).toBe(52);
  });

  it('a step-down plan subtracts the step and refuses deposits below zero', () => {
    const ok = readTargetForm(form({ kind: 'step_down', frequency: 'monthly', count: '12', startAmount: '10000', step: '500' }));
    expect(ok.input).toMatchObject({ startAmount: 1_000_000, step: -50_000 });
    expect(readTargetForm(form({ kind: 'step_down', frequency: 'monthly', count: '12', startAmount: '5000', step: '1000' })).errors.step).toMatch(/zero or less/);
  });

  it('goal first offers flat and step up, and either reaches the total exactly', () => {
    const flat = readTargetForm(form({ kind: 'goal', frequency: 'monthly', count: '12', goalTotal: '100000' }));
    expect(flat.goal?.flat).toEqual({ startAmount: 833_400, step: 0, last: 832_600 });
    expect(flat.input).toMatchObject({ kind: 'goal', startAmount: 833_400, step: 0, goalTotal: 10_000_000 });
    const up = readTargetForm(form({ kind: 'goal', frequency: 'monthly', count: '12', goalTotal: '100000', goalOption: 'step_up' }));
    expect(planTotal(up.plan!)).toBe(10_000_000);
    expect(up.input!.step).toBeGreaterThan(0);
    expect(readTargetForm(form({ kind: 'goal', frequency: 'monthly', count: '12', goalTotal: '12000', goalOption: 'step_up', goalFirst: '2000' })).errors.goalFirst).toBeTruthy();
  });

  it('reads the link and the monthly cap', () => {
    const r = readTargetForm(form({ saveFor: 'due:abc', monthlyCap: '8000' }));
    expect(r.input).toMatchObject({ allocDueId: 'abc', allocLoanId: null });
    expect(r.monthlyCap).toBe(800_000);
    expect(readTargetForm(form({ monthlyCap: '-1' })).errors.monthlyCap).toBeTruthy();
  });

  it('round-trips the presets', () => {
    for (const key of ['weekly50', 'lakh12'] as const) {
      const input = presetInput(key, today);
      expect(readTargetForm(toFormValues(input, null)).input).toEqual(input);
    }
  });
});
