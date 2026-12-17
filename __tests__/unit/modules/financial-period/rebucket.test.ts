import { spMidnight } from '@core/helpers/dates';
import type { PeriodWindow, RebucketRow } from '@modules/financial-period/financial-period.types';
import { planMoves, referenceDateOf } from '@modules/financial-period/helpers/rebucket';

const account = (id: string, date: string, periodId = 'future'): RebucketRow => ({
  id,
  periodId,
  date: spMidnight(date),
  billDueDate: null,
  accountType: 'checking',
  closingDay: null,
  dueDay: null,
  recurrenceType: null,
  recurrenceFrequency: null,
  dayOfMonth: null,
  nextExecution: null,
});

const card = (id: string, date: string, billDueDate: string): RebucketRow => ({
  ...account(id, date),
  billDueDate: spMidnight(billDueDate),
  accountType: 'credit_card',
  closingDay: 25,
  dueDay: 5,
});

const salary = (id: string, date: string): RebucketRow => ({
  ...account(id, date),
  recurrenceType: 'income',
  recurrenceFrequency: 'monthly',
  dayOfMonth: 5,
  nextExecution: spMidnight('2027-02-05'),
});

const window = (id: string, start: string, end: string): PeriodWindow => ({
  id,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
});

describe('referenceDateOf', () => {
  it('uses the transaction date on an account', () => {
    expect(referenceDateOf(account('a', '2027-01-06'))).toEqual(spMidnight('2027-01-06'));
  });

  it('uses the closing of the stored bill on a card, not the purchase date', () => {
    expect(referenceDateOf(card('c', '2026-12-28', '2027-02-05'))).toEqual(
      spMidnight('2027-01-25')
    );
  });

  it('falls back to the date on a card without bill', () => {
    expect(
      referenceDateOf({ ...card('c', '2026-12-28', '2027-02-05'), billDueDate: null })
    ).toEqual(spMidnight('2026-12-28'));
  });

  it('uses the occurrence of an early salary and the day of a late one', () => {
    expect(referenceDateOf(salary('s', '2027-01-03'))).toEqual(spMidnight('2027-01-05'));
    expect(referenceDateOf(salary('s', '2027-01-07'))).toEqual(spMidnight('2027-01-07'));
  });

  it('ignores a link to a recurrence that is not a monthly income', () => {
    const bill = { ...salary('b', '2027-01-03'), recurrenceType: 'expense' as const };
    expect(referenceDateOf(bill)).toEqual(spMidnight('2027-01-03'));
  });
});

describe('planMoves', () => {
  const open = window('open', '2026-12-05', '2027-01-08');
  const future = window('future', '2027-01-08', '2027-02-05');

  it('moves only the rows whose reference now falls in another period', () => {
    const rows = [
      account('fits', '2027-01-07'),
      account('stays', '2027-01-08'),
      card('closes-in-open', '2027-01-02', '2027-01-05'),
      salary('early-salary', '2027-01-03'),
    ];

    expect(planMoves(rows, [open, future])).toEqual([
      { periodId: 'open', ids: ['fits', 'closes-in-open', 'early-salary'] },
    ]);
  });

  it('keeps a reference outside the window at the nearest edge', () => {
    const rows = [account('early', '2026-11-20', 'gone'), account('late', '2027-03-01', 'gone')];

    expect(planMoves(rows, [open, future])).toEqual([
      { periodId: 'open', ids: ['early'] },
      { periodId: 'future', ids: ['late'] },
    ]);
  });

  it('moves nothing when every row is already in place', () => {
    expect(planMoves([account('a', '2027-01-20')], [open, future])).toEqual([]);
  });
});
