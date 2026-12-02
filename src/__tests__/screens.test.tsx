/**
 * Smoke test: renders every route against a real (in-memory) SQLite database
 * seeded through the services, and records a payment through the UI.
 */
import { format, startOfMonth, subMonths } from 'date-fns';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import type { SqlDb } from '../db/sql';
import { openTestDatabase } from '../db/testing/nodeDb';
import { createLoan, recordPayment, recordPrepayment, type ServiceContext } from '../services';
import { shareCsv, shareTextFile } from '../platform/files';
import { useAppStore } from '../stores/appStore';

let mockDb: SqlDb & { close(): void };
let n = 0;

jest.mock('../db/expoDb', () => ({ getDatabase: () => Promise.resolve(mockDb) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => `ui-${Date.now()}-${Math.random()}` }));
jest.mock('../platform/notifications', () => ({
  configureNotifications: jest.fn(),
  syncReminders: jest.fn(() => Promise.resolve()),
  onReminderTapped: jest.fn(() => () => undefined),
  requestNotificationPermission: jest.fn(() => Promise.resolve(true)),
  remindersSupported: true,
}));
jest.mock('../platform/googleAuth', () => ({
  googleSyncAvailable: () => false,
  getAccessToken: jest.fn(() => Promise.resolve(null)),
  invalidateToken: jest.fn(() => Promise.resolve()),
  signOutGoogle: jest.fn(() => Promise.resolve()),
}));
jest.mock('../platform/files', () => ({
  shareCsv: jest.fn(() => Promise.resolve()),
  sharePdf: jest.fn(() => Promise.resolve()),
  shareTextFile: jest.fn(() => Promise.resolve()),
  pickTextFile: jest.fn(() => Promise.resolve(null)),
  fileStamp: () => 'stamp',
}));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: () => Promise.resolve() }));
jest.mock('@react-native-community/datetimepicker', () => {
  const Picker = () => null;
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});

let fibe = '';
let navi = '';
let paymentId = '';
let prepaymentId = '';
let hdfc = '';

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
  prepaymentId = await recordPrepayment(ctx, {
    loanId: fibe,
    effectiveDate: '2025-08-10',
    amount: 2500000,
    fee: 0,
    strategy: 'reduce_tenure',
    mode: 'upi',
    reference: 'PRE1',
    notes: null,
  });
  hdfc = await createLoan(ctx, {
    name: 'HDFC',
    lender: 'HDFC Bank',
    category: 'consumer',
    originalAmount: 5000000,
    principal: 5000000,
    annualRate: 1400,
    interestType: 'reducing',
    tenureMonths: 12,
    emi: 448900,
    emiDay: 1,
    // Started two months ago so it is mid-way through, whenever the test runs.
    startDate: format(subMonths(startOfMonth(new Date()), 2), 'yyyy-MM-dd'),
    firstEmiDate: format(subMonths(startOfMonth(new Date()), 1), 'yyyy-MM-dd'),
    emiRounding: 'rupee',
    prepayAccrual: 'daily',
    brokenPeriod: 'none',
    notes: null,
  });
});

afterAll(() => mockDb.close());

function loanState(id: string) {
  const s = useAppStore.getState().loans.find((l) => l.loan.id === id);
  if (!s) throw new Error('loan not loaded');
  return s;
}

/** Wait for the modal to close after saving so its navigation doesn't leak into the next test. */
async function settle(textOnModal: string) {
  await waitFor(() => expect(screen.queryByText(textOnModal)).toBeNull());
}

async function open(url: string) {
  useAppStore.setState({ status: 'idle' });
  await useAppStore.getState().init();
  expect(useAppStore.getState().status).toBe('ready');
  await renderRouter('./src/app', { initialUrl: url });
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
    expect(await screen.findByText('Active (3)')).toBeTruthy();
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
    expect(await screen.findByText(/^All \(2\d\)$/)).toBeTruthy(); // shorter after the seeded prepayment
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
    await fireEvent.press(await screen.findByText('Save payment'));
    await waitFor(() => {
      const s = loanState(navi);
      expect(s.facts.payments).toHaveLength(1);
      expect(s.snapshot.schedule[0]!.status).toBe('paid');
    });
    await settle('Save payment');
  });
});

describe('prepayments, corrections, closure, reports, backup', () => {
  it('payments history includes prepayments', async () => {
    await open('/payments');

    expect(await screen.findByText('Fibe · Prepayment')).toBeTruthy();
  });

  it('loan details list prepayments and management actions', async () => {
    await open(`/loan/${fibe}`);
    expect(await screen.findByText(/^saves ₹/)).toBeTruthy();
    expect(screen.getByText('Close loan')).toBeTruthy();
    expect(screen.getByText('Lender shows a different balance')).toBeTruthy();
  });

  it('prepayment detail shows its impact', async () => {
    await open(`/prepayment/${prepaymentId}`);
    expect(await screen.findByText('PRE1')).toBeTruthy();
    expect(screen.getByText('Interest saved (est.)')).toBeTruthy();
  });

  it('records a prepayment with a live comparison', async () => {
    await open(`/prepayment/new?loanId=${navi}`);
    await fireEvent.changeText(await screen.findByLabelText('Prepayment amount'), '10000');
    expect(await screen.findByText('Estimated interest saved')).toBeTruthy();
    expect(screen.getByText('Compare')).toBeTruthy();
    await fireEvent.press(screen.getByText('Save prepayment'));
    await waitFor(() => {
      const s = loanState(navi);
      expect(s.facts.prepayments).toHaveLength(1);
      expect(s.facts.prepayments[0]!.amount).toBe(1000000);
    });
    await settle('Save prepayment');
  });

  it('records a lender balance correction', async () => {
    await open(`/loan/${hdfc}/correct`);
    await fireEvent.changeText(await screen.findByLabelText('Outstanding principal per lender'), '30000');
    expect(await screen.findByText('Payoff calculated')).toBeTruthy();
    await fireEvent.press(screen.getByText('Save correction'));
    await waitFor(() => {
      const s = loanState(hdfc);
      expect(s.facts.adjustments).toHaveLength(1);
      expect(s.snapshot.lastLenderCheckpoint?.balance).toBe(3000000);
    });
    await settle('Save correction');
  });

  it('forecloses a loan', async () => {
    await open(`/loan/${hdfc}/close`);
    await fireEvent.press(await screen.findByText('Foreclosed (paid off early)'));
    expect(await screen.findByText('Principal paid to close')).toBeTruthy();
    await fireEvent.press(screen.getByText('Close loan'));
    await waitFor(() => {
      const s = loanState(hdfc);
      expect(s.loan.status).toBe('closed');
      expect(s.snapshot.outstanding).toBe(0);
    });
    await settle('Principal paid to close');
  });

  it('reports screen exports CSV', async () => {
    await open('/reports');
    expect(await screen.findByText('Money paid, last 12 months')).toBeTruthy();
    await fireEvent.press(screen.getByText('Payment history (CSV)'));
    await waitFor(() => expect(shareCsv).toHaveBeenCalledWith('payoff-payments-stamp.csv', expect.stringContaining('Prepayment (reduce tenure)')));
  });

  it('settings backs up all data', async () => {
    await open('/settings');
    expect(await screen.findByText('Remind me about EMIs')).toBeTruthy();
    expect(screen.getByText(/Sync isn't available in this version/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Back up now'));
    await waitFor(() => expect(shareTextFile).toHaveBeenCalled());
    const [name, json] = (shareTextFile as jest.Mock).mock.calls[0] as [string, string];
    expect(name).toBe('payoff-backup-stamp.json');
    expect(JSON.parse(json)).toMatchObject({ app: 'payoff', format: 1 });
    await waitFor(() => expect(useAppStore.getState().settings.lastBackupAt).not.toBeNull());
  });
});
