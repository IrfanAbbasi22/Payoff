import type { SqlDb } from '@/lib/db/sql';
import { openTestDatabase } from '../fixtures/testDb';
import type { LoanInput } from '@/features/loans/schemas/loanSchemas';
import { createLoan, deleteLoan, getLoanState, listLoanStates, updateLoan } from '@/features/loans/services/loanService';
import { deleteBalanceCorrection, recordBalanceCorrection } from '@/features/loans/services/correctionService';
import { deletePayment, recordPayment } from '@/features/payments/services/paymentService';
import { recordPrepayment } from '@/features/prepayments/services/prepaymentService';
import { type ServiceContext } from '@/lib/serviceContext';
import { mergeSyncData, type SyncData } from '@/features/sync/utils/merge';
import { readLocalSyncData, syncNow, type RemoteStore, type SyncDocument } from '@/features/sync/services/syncService';

let clock = new Date(2025, 3, 10, 9, 30);
let n = 0;
const opened: (SqlDb & { close(): void })[] = [];

async function device(name: string): Promise<ServiceContext> {
  const db = await openTestDatabase();
  opened.push(db);
  return { db, now: () => clock, newId: () => `${name}-${++n}` };
}

function memoryRemote(): RemoteStore & { doc: SyncDocument | null; uploads: number } {
  const r = {
    doc: null as SyncDocument | null,
    uploads: 0,
    download: async () => (r.doc ? (JSON.parse(JSON.stringify(r.doc)) as SyncDocument) : null),
    upload: async (d: SyncDocument) => {
      r.doc = JSON.parse(JSON.stringify(d)) as SyncDocument;
      r.uploads++;
    },
  };
  return r;
}

const tick = (minutes = 1) => {
  clock = new Date(clock.getTime() + minutes * 60_000);
};

beforeEach(() => {
  clock = new Date(2025, 3, 10, 9, 30);
});
afterEach(() => {
  while (opened.length) opened.pop()!.close();
});

const loanInput = (over: Partial<LoanInput> = {}): LoanInput => ({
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
  startDate: '2025-01-05',
  firstEmiDate: '2025-02-05',
  emiRounding: 'rupee',
  prepayAccrual: 'daily',
  brokenPeriod: 'none',
  notes: null,
  ...over,
});

const pay = (loanId: string, seq: number, paidOn: string, reference: string | null = null) => ({
  loanId,
  installmentSeq: seq,
  paidOn,
  amount: 832800,
  charges: 0,
  mode: 'upi' as const,
  reference,
  notes: null,
});

async function summary(ctx: ServiceContext) {
  return (await listLoanStates(ctx)).map((s) => ({
    name: s.loan.name,
    emi: s.loan.emi,
    payments: s.facts.payments.map((p) => `${p.installmentSeq}:${p.paidOn}`).sort(),
    prepayments: s.facts.prepayments.length,
    adjustments: s.facts.adjustments.length,
    outstanding: s.snapshot.outstanding,
  }));
}

describe('sync between two devices', () => {
  it('first sync uploads; the second device receives everything; repeats are no-ops', async () => {
    const phone = await device('phone');
    const laptop = await device('laptop');
    const drive = memoryRemote();

    const id = await createLoan(phone, loanInput());
    await recordPayment(phone, pay(id, 1, '2025-02-05', 'UTR1'));
    expect(await syncNow(phone, drive)).toMatchObject({ pulled: false, pushed: true });

    expect(await syncNow(laptop, drive)).toMatchObject({ pulled: true, pushed: false });
    expect(await summary(laptop)).toEqual(await summary(phone));
    const laptopState = await getLoanState(laptop, id);
    expect(laptopState.snapshot.schedule[0]?.status).toBe('paid');
    const installments = await laptop.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM installments');
    expect(installments?.n).toBe(30);

    expect(await syncNow(phone, drive)).toMatchObject({ pulled: false, pushed: false });
    expect(await syncNow(laptop, drive)).toMatchObject({ pulled: false, pushed: false });
    expect(drive.uploads).toBe(1);
  });

  it('merges changes made on both devices while apart', async () => {
    const phone = await device('phone');
    const laptop = await device('laptop');
    const drive = memoryRemote();
    const fibe = await createLoan(phone, loanInput());
    await syncNow(phone, drive);
    await syncNow(laptop, drive);

    tick();
    await recordPayment(phone, pay(fibe, 1, '2025-02-05'));
    const navi = await createLoan(laptop, loanInput({ name: 'Navi', lender: 'Navi' }));
    await recordPrepayment(laptop, { loanId: fibe, effectiveDate: '2025-03-20', amount: 1000000, fee: 0, strategy: 'reduce_tenure', mode: 'upi', reference: null, notes: null });

    await syncNow(phone, drive);
    await syncNow(laptop, drive);
    await syncNow(phone, drive);
    const a = await summary(phone);
    expect(a).toEqual(await summary(laptop));
    expect(a.map((l) => l.name).sort()).toEqual(['Fibe', 'Navi']);
    expect(a.find((l) => l.name === 'Fibe')).toMatchObject({ payments: ['1:2025-02-05'], prepayments: 1 });
    expect((await getLoanState(phone, navi)).loan.name).toBe('Navi');
  });

  it('the newer edit of the same loan wins', async () => {
    const phone = await device('phone');
    const laptop = await device('laptop');
    const drive = memoryRemote();
    const id = await createLoan(phone, loanInput());
    await syncNow(phone, drive);
    await syncNow(laptop, drive);

    tick();
    await updateLoan(phone, id, loanInput({ name: 'Fibe (phone edit)' }));
    tick();
    await updateLoan(laptop, id, loanInput({ name: 'Fibe (laptop edit)' }));
    await syncNow(phone, drive);
    await syncNow(laptop, drive);
    await syncNow(phone, drive);
    expect((await getLoanState(phone, id)).loan.name).toBe('Fibe (laptop edit)');
    expect((await getLoanState(laptop, id)).loan.name).toBe('Fibe (laptop edit)');
  });

  it('carries deletes: payments, corrections and whole loans', async () => {
    const phone = await device('phone');
    const laptop = await device('laptop');
    const drive = memoryRemote();
    const fibe = await createLoan(phone, loanInput());
    const navi = await createLoan(phone, loanInput({ name: 'Navi' }));
    const p1 = await recordPayment(phone, pay(fibe, 1, '2025-02-05'));
    const adj = await recordBalanceCorrection(phone, { loanId: fibe, asOfDate: '2025-03-05', lenderBalance: 19000000, thenKeep: 'emi', source: 'statement', reason: null });
    await syncNow(phone, drive);
    await syncNow(laptop, drive);
    expect((await getLoanState(laptop, fibe)).facts.adjustments).toHaveLength(1);

    tick();
    await deletePayment(laptop, p1);
    await deleteBalanceCorrection(laptop, adj);
    await deleteLoan(laptop, navi);
    await syncNow(laptop, drive);
    await syncNow(phone, drive);

    const s = await getLoanState(phone, fibe);
    expect(s.facts.payments).toHaveLength(0);
    expect(s.facts.adjustments).toHaveLength(0);
    expect((await listLoanStates(phone)).map((l) => l.loan.name)).toEqual(['Fibe']);
    // The deleted loan does not come back from the phone's older copy.
    await syncNow(laptop, drive);
    expect((await listLoanStates(laptop)).map((l) => l.loan.name)).toEqual(['Fibe']);
  });

  it('keeps one payment when both devices recorded the same reference', async () => {
    const phone = await device('phone');
    const laptop = await device('laptop');
    const drive = memoryRemote();
    const id = await createLoan(phone, loanInput());
    await syncNow(phone, drive);
    await syncNow(laptop, drive);
    tick();
    await recordPayment(phone, pay(id, 1, '2025-02-05', 'UTR-SAME'));
    tick();
    await recordPayment(laptop, pay(id, 1, '2025-02-05', 'UTR-SAME'));
    await syncNow(phone, drive);
    await syncNow(laptop, drive);
    await syncNow(phone, drive);
    for (const d of [phone, laptop]) {
      const s = await getLoanState(d, id);
      expect(s.facts.payments).toHaveLength(1);
      expect(s.facts.payments[0]!.id).toMatch(/^phone-/);
    }
  });

  it('refuses a copy written by a newer app version', async () => {
    const phone = await device('phone');
    const drive = memoryRemote();
    await createLoan(phone, loanInput());
    await syncNow(phone, drive);
    drive.doc!.schemaVersion = 99;
    await expect(syncNow(phone, drive)).rejects.toMatchObject({ code: 'NEWER_APP' });
  });
});

describe('merge', () => {
  it('is order-independent', async () => {
    const a = await device('a');
    const b = await device('b');
    await createLoan(a, loanInput());
    tick();
    const idB = await createLoan(b, loanInput({ name: 'Navi' }));
    await recordPayment(b, pay(idB, 1, '2025-02-05'));
    const da: SyncData = await readLocalSyncData(a.db);
    const db: SyncData = await readLocalSyncData(b.db);
    expect(JSON.stringify(mergeSyncData(da, db))).toBe(JSON.stringify(mergeSyncData(db, da)));
  });
});
