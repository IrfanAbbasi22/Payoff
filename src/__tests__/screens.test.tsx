/**
 * Smoke test: renders every route against a real (in-memory) SQLite database
 * seeded through the services, and records a payment through the UI.
 */
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { SqlDb } from '../db/sql';
import { openTestDatabase } from '../db/testing/nodeDb';
import { createLoan, getLoanState, recordPayment, type ServiceContext } from '../services';
import { useAppStore } from '../stores/appStore';

let mockDb: SqlDb & { close(): void };
let n = 0;

jest.mock('../db/expoDb', () => ({ getDatabase: () => Promise.resolve(mockDb) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `ui-${Date.now()}-${Math.random()}` }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: () => Promise.resolve() }));
jest.mock('@react-native-community/datetimepicker', () => {
  const Picker = () => null;
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});

let fibe = '';
let navi = '';
let paymentId = '';

beforeAll(async () => {
  mockDb = await openTestDatabase();
  const ctx: ServiceContext = { db: mockDb, now: () => new Date(), newId: () => `seed-${++n}` };
  fibe = await createLoan(ctx, {
    name: 'Fibe',
    lender: 'Fibe',
    category: 'personal',
    originalAmount: 20000000,
    principal: 20000000,
    annualRate: 1800,
    interestType: 'reducing',
    tenureMonths: 30,
    emi: 832800,
    emiDay: 5,
    startDate: '2025-06-05',
    firstEmiDate: '2025-07-05',
    emiRounding: 'rupee',
    prepayAccrual: 'daily',
    brokenPeriod: 'none',
    notes: null,
  });
  navi = await createLoan(ctx, {
    name: 'Navi',
    lender: 'Navi',
    category: 'personal',
    originalAmount: 10000000,
    principal: 10000000,
    annualRate: 1600,
    interestType: 'reducing',
    tenureMonths: 24,
    emi: 489600,
    emiDay: 12,
    startDate: '2025-09-12',
    firstEmiDate: '2025-10-12',
    emiRounding: 'rupee',
    prepayAccrual: 'daily',
    brokenPeriod: 'none',
    notes: null,
  });
  paymentId = await recordPayment(ctx, {
    loanId: fibe,
    installmentSeq: 1,
    paidOn: '2025-07-05',
    amount: 832800,
    charges: 0,
    mode: 'auto_debit',
    reference: 'UTR001',
    notes: null,
  });
});

afterAll(() => mockDb.close());

async function open(url: string) {
  useAppStore.setState({ status: 'idle' });
  await renderRouter('./src/app', { initialUrl: url });
  await waitFor(() => expect(useAppStore.getState().status).toBe('ready'));
}

describe('screens render with real data', () => {
  it('dashboard', async () => {
    await open('/');
    expect(await screen.findByText('Total outstanding')).toBeTruthy();
    expect(screen.getByText('Outstanding by loan')).toBeTruthy();
    expect(screen.getAllByText(/Fibe/).length).toBeGreaterThan(0);
  });

  it('loans list', async () => {
    await open('/loans');
    expect(await screen.findByText('Active (2)')).toBeTruthy();
    expect(screen.getByText('Navi')).toBeTruthy();
  });

  it('calendar', async () => {
    await open('/calendar');
    expect(await screen.findByText('EMI commitment this month')).toBeTruthy();
  });

  it('payments history', async () => {
    await open('/payments');
    expect(await screen.findByText('Fibe · EMI 1')).toBeTruthy();
  });

  it('settings', async () => {
    await open('/settings');
    expect(await screen.findByText('Theme')).toBeTruthy();
  });

  it('loan details', async () => {
    await open(`/loan/${fibe}`);
    expect(await screen.findByText('Outstanding principal')).toBeTruthy();
    expect(screen.getByText('Repayment progress')).toBeTruthy();
  });

  it('schedule', async () => {
    await open(`/loan/${fibe}/schedule`);
    expect(await screen.findByText('All (30)')).toBeTruthy();
  });

  it('add loan form', async () => {
    await open('/loan/new');
    expect(await screen.findByText('Save loan')).toBeTruthy();
  });

  it('edit loan form is prefilled', async () => {
    await open(`/loan/${navi}/edit`);
    expect(await screen.findByText('Save changes')).toBeTruthy();
    expect(screen.getAllByDisplayValue('Navi')).toHaveLength(2); // name and lender
    expect(screen.getByDisplayValue('4896')).toBeTruthy();
  });

  it('payment detail', async () => {
    await open(`/payment/${paymentId}`);
    expect(await screen.findByText('UTR001')).toBeTruthy();
  });

  it('simulator', async () => {
    await open('/simulator');
    expect(await screen.findByText('Side by side')).toBeTruthy();
  });

  it('add sheet', async () => {
    await open('/add');
    expect(await screen.findByText('Record an EMI payment')).toBeTruthy();
  });

  it('records an EMI payment through the form', async () => {
    await open(`/payment/new?loanId=${navi}`);
    fireEvent.press(await screen.findByText('Save payment'));
    await waitFor(async () => {
      const ctx = useAppStore.getState().ctx!;
      const s = await getLoanState(ctx, navi);
      expect(s.facts.payments).toHaveLength(1);
      expect(s.snapshot.schedule[0]!.status).toBe('paid');
    });
  });
});
