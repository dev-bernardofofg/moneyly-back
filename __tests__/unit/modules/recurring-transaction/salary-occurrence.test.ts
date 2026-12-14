import { spMidnight } from '@core/helpers/dates';
import {
  pickSalaryRecurrence,
  salaryOccurrenceNear,
} from '@modules/recurring-transaction/helpers/salary-occurrence';

const day = (value: string) => spMidnight(value);
const monthly = (dayOfMonth: number | null) => ({
  dayOfMonth,
  nextExecution: day('2027-01-06'),
});

describe('salaryOccurrenceNear', () => {
  it('finds the occurrence right after a salary that came early', () => {
    expect(salaryOccurrenceNear(monthly(6), day('2026-12-04'))).toEqual(day('2026-12-06'));
  });

  it('finds the occurrence right before a salary that came late', () => {
    expect(salaryOccurrenceNear(monthly(6), day('2026-12-08'))).toEqual(day('2026-12-06'));
  });

  it('goes by the day of the month, even before the recurrence was registered', () => {
    expect(salaryOccurrenceNear(monthly(6), day('2026-10-03'))).toEqual(day('2026-10-06'));
  });

  it('finds none when the income is more than seven days away', () => {
    expect(salaryOccurrenceNear(monthly(6), day('2026-12-20'))).toBeNull();
    expect(salaryOccurrenceNear(monthly(6), day('2026-12-13'))).toEqual(day('2026-12-06'));
    expect(salaryOccurrenceNear(monthly(6), day('2026-12-14'))).toBeNull();
  });

  it('uses the last day of a month that is too short for the day', () => {
    expect(salaryOccurrenceNear(monthly(31), day('2027-02-27'))).toEqual(day('2027-02-28'));
  });

  it('crosses the year when the occurrence is in January', () => {
    expect(salaryOccurrenceNear(monthly(2), day('2026-12-30'))).toEqual(day('2027-01-02'));
  });

  it('falls back to the day of the next execution when the recurrence has no day', () => {
    expect(salaryOccurrenceNear(monthly(null), day('2026-12-04'))).toEqual(day('2026-12-06'));
  });
});

describe('pickSalaryRecurrence', () => {
  const recurrence = (id: string, overrides: object = {}) => ({
    id,
    type: 'income',
    isActive: true,
    amount: 100000,
    frequency: 'monthly' as const,
    dayOfMonth: 6,
    dayOfWeek: null,
    nextExecution: day('2027-01-06'),
    startDate: null,
    totalInstallments: null,
    executedInstallments: 0,
    ...overrides,
  });

  it('picks the largest active monthly income', () => {
    const list = [
      recurrence('small'),
      recurrence('salary', { amount: 600000 }),
      recurrence('inactive', { amount: 900000, isActive: false }),
      recurrence('expense', { amount: 900000, type: 'expense' }),
      recurrence('weekly', { amount: 900000, frequency: 'weekly' }),
    ];

    expect(pickSalaryRecurrence(list)!.id).toBe('salary');
  });

  it('finds no salary when there is no monthly income', () => {
    expect(pickSalaryRecurrence([recurrence('expense', { type: 'expense' })])).toBeNull();
  });
});
