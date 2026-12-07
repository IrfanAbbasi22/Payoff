import { loanFormSchema, loanFormToInput, loanToForm, type LoanFormValues, type LoanInput } from '@/features/loans/schemas/loanSchemas';

const base: LoanFormValues = {
  mode: 'new',
  name: 'Navi',
  lender: 'Navi',
  category: 'personal',
  originalAmount: '',
  principal: '',
  annualRate: '29.96',
  interestType: 'reducing',
  tenureMonths: '15',
  emi: '3640',
  emiDay: '4',
  startDate: '2026-12-07',
  firstEmiDate: '2027-01-04',
  emiRounding: 'rupee',
  prepayAccrual: 'daily',
  brokenPeriod: 'none',
  notes: '',
  priorEmis: '',
  lastEmi: '',
};

// What the Navi app showed on 7 Dec 2026: 6 of 15 EMIs paid, ₹3,640 a month, last ₹2,475.
const navi: LoanFormValues = { ...base, mode: 'running', priorEmis: '6', lastEmi: '2475', originalAmount: '90000' };

const fieldErrors = (v: LoanFormValues) => {
  const r = loanFormSchema.safeParse(v);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]));
};

describe('loan form, already running', () => {
  test('running form to input', () => {
    expect(fieldErrors(navi)).toEqual({});
    expect(loanFormToInput(navi)).toMatchObject({
      principal: 2808539,
      originalAmount: 9000000,
      tenureMonths: 9,
      priorEmis: 6,
      emi: 364000,
      startDate: '2026-12-04',
      firstEmiDate: '2027-01-04',
      emiDay: 4,
      interestType: 'reducing',
      brokenPeriod: 'none',
    });
  });

  test('blank optional fields', () => {
    const input = loanFormToInput({ ...navi, lastEmi: '', originalAmount: '' });
    const equal = loanFormToInput({ ...navi, lastEmi: '3640', originalAmount: '' });
    expect(input.principal).toBe(equal.principal);
    expect(input.originalAmount).toBe(input.principal);
  });

  test('form validation', () => {
    expect(fieldErrors({ ...navi, priorEmis: '15' })).toHaveProperty('tenureMonths');
    expect(fieldErrors({ ...navi, priorEmis: '' })).toHaveProperty('priorEmis');
    expect(fieldErrors({ ...navi, lastEmi: 'abc' })).toHaveProperty('lastEmi');
    expect(fieldErrors({ ...navi, principal: '' })).toEqual({});
    expect(fieldErrors({ ...base, principal: '' })).toHaveProperty('principal');
  });

  test('month-end next EMI', () => {
    const input = loanFormToInput({ ...navi, firstEmiDate: '2027-03-31', emiDay: '31' });
    expect(input.startDate).toBe('2027-02-28');
  });

  test('edit round trip keeps the stored figures', () => {
    const saved = loanFormToInput(navi);
    const reopened = loanToForm(saved);
    expect(reopened).toMatchObject({ mode: 'running', priorEmis: '6', tenureMonths: '15', lastEmi: '2475', originalAmount: '90000', emi: '3640' });
    expect(loanFormToInput(reopened)).toEqual(saved);
  });

  test('regular loans round trip unchanged', () => {
    const regular: LoanInput = { ...loanFormToInput({ ...base, principal: '90000', originalAmount: '90000', emi: '7267', startDate: '2026-06-04', firstEmiDate: '2026-07-04' }) };
    expect(regular.priorEmis).toBeNull();
    expect(loanToForm(regular).mode).toBe('new');
    expect(loanFormToInput(loanToForm(regular))).toEqual(regular);
  });
});
