import { spMidnight } from '@core/helpers/dates';
import type { RecurringTransaction } from '@infra/db/schema.types';
import { matchRecurringPayments } from '@modules/recurring-transaction/helpers/payment-match';
import { getOccurrenceKey } from '@modules/recurring-transaction/helpers/occurrence-key';
import type { PaymentRow } from '@modules/recurring-transaction/recurring-transaction.types';

const recurrence = (over: Partial<RecurringTransaction> = {}): RecurringTransaction =>
  ({
    id: 'gym',
    type: 'expense',
    frequency: 'monthly',
    isActive: true,
    accountId: 'checking',
    amount: 10000,
    title: 'Academia Azul',
    statementKey: 'academia azul',
    dayOfMonth: 10,
    nextExecution: spMidnight('2026-11-10'),
    ...over,
  }) as RecurringTransaction;

const row = (over: Partial<PaymentRow> = {}): PaymentRow => ({
  id: 'line-1',
  title: 'Academia Azul',
  amount: 10000,
  date: spMidnight('2026-11-09'),
  accountId: 'checking',
  ...over,
});

const match = (
  rows: PaymentRow[],
  recurrences: RecurringTransaction[] = [recurrence()],
  paidKeys = new Set<string>(),
  defaultAccountId: string | null = null
) =>
  Object.fromEntries(
    matchRecurringPayments({
      rows,
      recurrences,
      defaultAccountId,
      activeAccountIds: new Set(['checking', 'card']),
      paidKeys,
    })
  );

describe('matchRecurringPayments', () => {
  it('links a payment made one day before the occurrence', () => {
    expect(match([row()])).toEqual({ 'line-1': 'gym' });
  });

  it('links a payment 7 days and 30% away, the limits', () => {
    expect(match([row({ date: spMidnight('2026-11-03'), amount: 13000 })])).toEqual({
      'line-1': 'gym',
    });
  });

  it.each<[string, Partial<PaymentRow>]>([
    ['8 days away', { date: spMidnight('2026-11-02') }],
    ['31% more expensive', { amount: 13100 }],
    ['31% cheaper', { amount: 6900 }],
    ['of another key', { title: 'Academia Verde' }],
    ['on another account', { accountId: 'card' }],
  ])('does not link a payment %s', (_case, over) => {
    expect(match([row(over)])).toEqual({});
  });

  it.each<[string, Partial<RecurringTransaction>]>([
    ['weekly', { frequency: 'weekly' }],
    ['paused', { isActive: false }],
    ['income', { type: 'income' }],
  ])('does not link to a %s recurrence', (_case, over) => {
    expect(match([row()], [recurrence(over)])).toEqual({});
  });

  it('matches a recurrence without account on the default account only', () => {
    const loose = [recurrence({ accountId: null })];

    expect(match([row()], loose, new Set(), 'checking')).toEqual({ 'line-1': 'gym' });
    expect(match([row()], loose, new Set(), null)).toEqual({});
  });

  it('matches a recurrence typed by hand by the key of its own title', () => {
    expect(match([row()], [recurrence({ statementKey: null })])).toEqual({ 'line-1': 'gym' });
  });

  it('never matches an empty key', () => {
    const numeric = recurrence({ title: '99Food', statementKey: null });

    expect(match([row({ title: '99Food' })], [numeric])).toEqual({});
  });

  it('gives an occurrence to the closest of two payments only', () => {
    const rows = [
      row({ id: 'far', date: spMidnight('2026-11-06') }),
      row({ id: 'near', date: spMidnight('2026-11-11') }),
    ];

    expect(match(rows)).toEqual({ near: 'gym' });
  });

  it('breaks a tie of days by the closest amount', () => {
    const rows = [row({ id: 'other', amount: 12000 }), row({ id: 'same', amount: 10100 })];

    expect(match(rows)).toEqual({ same: 'gym' });
  });

  it('counts the distance in days, whatever the time of the payment', () => {
    const rows = [
      row({ id: 'other', amount: 12000, date: spMidnight('2026-11-11') }),
      row({ id: 'same', amount: 10100, date: new Date('2026-11-11T18:00:00.000Z') }),
    ];

    expect(match(rows)).toEqual({ same: 'gym' });
  });

  it('puts the closest date before the closest amount', () => {
    const rows = [
      row({ id: 'exact', date: spMidnight('2026-11-05') }),
      row({ id: 'on-day', amount: 12500, date: spMidnight('2026-11-10') }),
    ];

    expect(match(rows)).toEqual({ 'on-day': 'gym' });
  });

  it('gives a payment to one of two recurrences only, the closest one', () => {
    const later = recurrence({ id: 'later', dayOfMonth: 14 });

    expect(match([row()], [later, recurrence()])).toEqual({ 'line-1': 'gym' });
  });

  it('does not link an occurrence that is already paid', () => {
    const paid = new Set([getOccurrenceKey('gym', spMidnight('2026-11-10'))]);

    expect(match([row()], [recurrence()], paid)).toEqual({});
  });

  it('pays the day 31 occurrence on the last day of a 30 day month', () => {
    const monthEnd = recurrence({ dayOfMonth: 31, nextExecution: spMidnight('2026-11-30') });
    const paid = new Set([getOccurrenceKey('gym', spMidnight('2026-11-30'))]);
    const payment = [row({ date: spMidnight('2026-11-29') })];

    expect(match(payment, [monthEnd])).toEqual({ 'line-1': 'gym' });
    expect(match(payment, [monthEnd], paid)).toEqual({});
  });
});

describe('matchRecurringPayments: installment lines', () => {
  const installment = row({ title: 'Academia Azul - Parcela 2/3' });

  it('does not link a purchase installment to a subscription', () => {
    expect(match([installment], [recurrence({ totalInstallments: null })])).toEqual({});
  });

  it('keeps the mark of a confirmed line on the typed title of the same entry', () => {
    expect(match([row(), installment], [recurrence({ totalInstallments: null })])).toEqual({});
  });

  it('links the installment of a recurrence paid in installments', () => {
    expect(match([installment], [recurrence({ totalInstallments: 12 })])).toEqual({
      'line-1': 'gym',
    });
  });
});

describe('matchRecurringPayments: deactivated account', () => {
  const closed = [recurrence({ accountId: 'closed' })];

  it('matches its recurrence on the default account, like the forecast', () => {
    expect(match([row()], closed, new Set(), 'checking')).toEqual({ 'line-1': 'gym' });
  });

  it('does not match its recurrence on another account', () => {
    expect(match([row({ accountId: 'card' })], closed, new Set(), 'checking')).toEqual({});
  });
});
