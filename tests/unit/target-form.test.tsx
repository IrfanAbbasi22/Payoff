// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { TargetForm } from '@/features/targets/components/TargetForm';
import { emptyFormValues } from '@/features/targets/utils/form';
import type { TargetInput } from '@/features/targets/schemas/targetSchemas';
import type { ISODate } from '@/types/domain';

afterEach(cleanup);

const today = '2027-01-04' as ISODate;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

function setup(opts: { startAtDetails?: boolean } = {}) {
  const onSubmit = vi.fn<(input: TargetInput, cap: number | null) => Promise<void>>(async () => {});
  render(<TargetForm initial={emptyFormValues(today)} startAtDetails={opts.startAtDetails} debts={[]} submitLabel="Create target" onSubmit={onSubmit} />);
  return { onSubmit };
}

describe('create flow', () => {
  it('step 1 picks a type and step 2 shows its fields', () => {
    setup();
    expect(screen.getByText('Step 1 of 2: how do you want to save?')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Goal first/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(field('Total to save')).toBeTruthy();
    expect(screen.queryByLabelText('First deposit')).toBeNull();
  });

  it('shows what is missing and does not submit an invalid form', async () => {
    const { onSubmit } = setup({ startAtDetails: true });
    type('Number of deposits (weeks)', '600');
    fireEvent.click(screen.getByRole('button', { name: 'Create target' }));
    expect(await screen.findByText('Give it a name')).toBeTruthy();
    expect(screen.getByText('The first deposit must be more than zero')).toBeTruthy();
    expect(screen.getByText('At most 520 deposits')).toBeTruthy();
    expect(field('Name').getAttribute('aria-invalid')).toBe('true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('refuses an end date that is not after the start', async () => {
    const { onSubmit } = setup({ startAtDetails: true });
    type('Name', 'Phone');
    type('First deposit', '50');
    fireEvent.click(screen.getByRole('tab', { name: 'End date' }));
    type('Last deposit by', '2027-01-04');
    fireEvent.click(screen.getByRole('button', { name: 'Create target' }));
    expect(await screen.findByText('The end must be after the start')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('previews the plan live and submits it in paise', async () => {
    const { onSubmit } = setup({ startAtDetails: true });
    type('Name', '₹50 challenge');
    type('First deposit', '50');
    type('Add each week', '50');
    type('Most I can save in a month (optional)', '5000');
    expect(screen.getByText('₹68,900')).toBeTruthy();
    expect(screen.getByText(/More than ₹5,000 in/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create target' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ name: '₹50 challenge', count: 52, startAmount: 5000, step: 5000 });
    expect(onSubmit.mock.calls[0]![1]).toBe(500_000);
  });
});
