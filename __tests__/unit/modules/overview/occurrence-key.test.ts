import { spMidnight } from '@core/helpers/dates';
import { materializedOccurrenceKeys } from '@modules/overview/helpers/occurrence-key';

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
