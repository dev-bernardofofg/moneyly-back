import { spMidnight } from '@core/helpers/dates';
import { getCurrentFinancialPeriod } from '@modules/financial-period/helpers/financial-period';
import { periodDateFor } from '@modules/transaction/helpers/period-date';

const card = (closingDay: number | null) => ({
  type: 'credit_card' as const,
  closingDay,
  dueDay: 5,
});
// Períodos de 5 a 5: o dia 5 já é do período que começa nele.
const periodStart = (date: string, closingDay: number | null = 25) =>
  getCurrentFinancialPeriod(5, 5, periodDateFor(card(closingDay), spMidnight(date), null))
    .startDate;

describe('periodDateFor', () => {
  it.each([
    ['2026-12-20', '2026-12-05'],
    ['2026-12-24', '2026-12-05'],
    ['2026-12-25', '2027-01-05'],
  ])('counts a card purchase of %s in the period its bill closes', (purchase, start) => {
    expect(periodStart(purchase)).toEqual(spMidnight(start));
  });

  it('counts a bill closing on the turn day only in the period that starts on it', () => {
    expect(periodStart('2026-12-20', 5)).toEqual(spMidnight('2027-01-05'));
  });

  it('follows the purchase date on a card without closing day', () => {
    expect(periodDateFor(card(null), spMidnight('2026-12-20'), null)).toEqual(
      spMidnight('2026-12-20')
    );
  });
});

describe('periodDateFor a salary', () => {
  const checking = { type: 'checking' as const, closingDay: null, dueDay: null };
  const salary = { dayOfMonth: 5, nextExecution: spMidnight('2027-01-05') };

  it('counts an early salary on the occurrence it pays', () => {
    expect(periodDateFor(checking, spMidnight('2026-12-03'), salary)).toEqual(
      spMidnight('2026-12-05')
    );
  });

  it('counts a late salary on the day it fell', () => {
    expect(periodDateFor(checking, spMidnight('2026-12-07'), salary)).toEqual(
      spMidnight('2026-12-07')
    );
  });

  it('follows the date when no occurrence is near', () => {
    expect(periodDateFor(checking, spMidnight('2026-12-20'), salary)).toEqual(
      spMidnight('2026-12-20')
    );
  });
});
