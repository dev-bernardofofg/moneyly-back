import { spMidnight } from '@core/helpers/dates';
import {
  materializedOccurrenceKeys,
  unpaidOccurrences,
} from '@modules/recurring-transaction/helpers/occurrence-key';

const day = (value: string) => spMidnight(value);
const salary = {
  id: 'salary',
  dayOfMonth: 6,
  nextExecution: day('2027-01-06'),
  frequency: 'monthly' as const,
};

describe('materializedOccurrenceKeys', () => {
  it('takes the occurrence a linked income pays, not the day it arrived', () => {
    const keys = materializedOccurrenceKeys(
      [{ recurringTransactionId: 'salary', date: day('2027-01-04') }],
      [salary]
    );

    expect([...keys]).toEqual(['salary:2027-01-06']);
  });

  it('keeps the own date when no occurrence is near or the recurrence is gone', () => {
    const keys = materializedOccurrenceKeys(
      [
        { recurringTransactionId: 'salary', date: day('2026-12-20') },
        { recurringTransactionId: 'removed', date: day('2027-01-04') },
        { recurringTransactionId: null, date: day('2027-01-04') },
      ],
      [salary]
    );

    expect([...keys]).toEqual(['salary:2026-12-20', 'removed:2027-01-04']);
  });

  it('keeps the own date of an entry linked to a recurrence that is not monthly', () => {
    const weekly = { ...salary, id: 'weekly', frequency: 'weekly' as const };
    const keys = materializedOccurrenceKeys(
      [{ recurringTransactionId: 'weekly', date: day('2027-01-04') }],
      [weekly]
    );

    expect([...keys]).toEqual(['weekly:2027-01-04']);
  });
});

describe('unpaidOccurrences', () => {
  const recurrence = {
    ...salary,
    type: 'income',
    dayOfWeek: null,
    startDate: null,
    totalInstallments: null,
    executedInstallments: 0,
  };
  const from = day('2027-01-04');
  const until = day('2027-03-01');

  it('drops the occurrence a linked income already paid', () => {
    const paid = materializedOccurrenceKeys(
      [{ recurringTransactionId: 'salary', date: day('2027-01-04') }],
      [salary]
    );

    expect(unpaidOccurrences(recurrence, from, until, paid)).toEqual([day('2027-02-06')]);
  });

  it('keeps every occurrence when nothing is paid', () => {
    expect(unpaidOccurrences(recurrence, from, until, new Set())).toEqual([
      day('2027-01-06'),
      day('2027-02-06'),
    ]);
  });

  it('drops the occurrence of January paid on December 30', () => {
    const newYear = { ...recurrence, dayOfMonth: 2, nextExecution: day('2027-01-02') };
    const paid = materializedOccurrenceKeys(
      [{ recurringTransactionId: 'salary', date: day('2026-12-30') }],
      [newYear]
    );

    expect(unpaidOccurrences(newYear, day('2026-12-30'), day('2027-02-10'), paid)).toEqual([
      day('2027-02-02'),
    ]);
  });
});
