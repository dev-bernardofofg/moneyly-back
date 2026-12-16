import { spMidnight, spMidnightOf } from '@core/helpers/dates';
import {
  billDueDateFor,
  billingDateFor,
  closingDateOf,
  dueClosingIn,
  dueDateInPeriod,
  invoiceDueDate,
  isBillClosed,
  nearestClosedDueDate,
  nearestDueDate,
  nextDueDate,
} from '@modules/account/helpers/billing-date';
import { getFinancialPeriodForMonth } from '@modules/financial-period/helpers/financial-period';

describe('invoiceDueDate', () => {
  it('bills a purchase before closing in the same cycle (due next month)', () => {
    expect(invoiceDueDate(spMidnight('2026-09-10'), 25, 5)).toEqual(spMidnight('2026-10-05'));
  });

  it('moves a purchase on or after closing to the next invoice', () => {
    expect(invoiceDueDate(spMidnight('2026-09-25'), 25, 5)).toEqual(spMidnight('2026-11-05'));
    expect(invoiceDueDate(spMidnight('2026-09-28'), 25, 5)).toEqual(spMidnight('2026-11-05'));
  });

  it('keeps the due date in the closing month when due day is after closing day', () => {
    expect(invoiceDueDate(spMidnight('2026-09-01'), 3, 10)).toEqual(spMidnight('2026-09-10'));
    expect(invoiceDueDate(spMidnight('2026-09-05'), 3, 10)).toEqual(spMidnight('2026-10-10'));
  });

  it('clamps the due day to the end of short months', () => {
    expect(invoiceDueDate(spMidnight('2026-01-10'), 15, 31)).toEqual(spMidnight('2026-01-31'));
    expect(invoiceDueDate(spMidnight('2026-01-20'), 15, 31)).toEqual(spMidnight('2026-02-28'));
  });

  it('crosses the year boundary', () => {
    expect(invoiceDueDate(spMidnight('2026-12-28'), 25, 5)).toEqual(spMidnight('2027-02-05'));
  });
});

describe('billingDateFor', () => {
  it('keeps the transaction date for checking accounts', () => {
    const date = spMidnight('2026-09-10');
    expect(billingDateFor({ type: 'checking', closingDay: null, dueDay: null }, date)).toBe(date);
  });
});

describe('bill due dates', () => {
  it('finds the due date inside a period that crosses the month', () => {
    expect(dueDateInPeriod(5, spMidnight('2026-09-20'), spMidnight('2026-10-19'))).toEqual(
      spMidnight('2026-10-05')
    );
    expect(dueDateInPeriod(25, spMidnight('2026-09-20'), spMidnight('2026-10-19'))).toEqual(
      spMidnight('2026-09-25')
    );
  });

  it('pairs a payment with the closest due date, before or after it', () => {
    expect(nearestDueDate(5, spMidnight('2026-10-03'))).toEqual(spMidnight('2026-10-05'));
    expect(nearestDueDate(5, spMidnight('2026-10-08'))).toEqual(spMidnight('2026-10-05'));
    expect(nearestDueDate(30, spMidnight('2026-10-02'))).toEqual(spMidnight('2026-09-30'));
  });

  it('returns the next due date, counting today', () => {
    expect(nextDueDate(21, spMidnight('2026-10-21'))).toEqual(spMidnight('2026-10-21'));
    expect(nextDueDate(5, spMidnight('2026-10-21'))).toEqual(spMidnight('2026-11-05'));
    expect(nextDueDate(31, spMidnight('2027-02-10'))).toEqual(spMidnight('2027-02-28'));
  });
});

describe('isBillClosed', () => {
  const due = spMidnight('2026-11-05');

  it.each(['2026-10-23', '2026-10-24'])('keeps the bill open before closing, on %s', (date) => {
    expect(isBillClosed(due, spMidnight(date), 25, 5)).toBe(false);
  });

  it.each(['2026-10-25', '2026-10-26'])('has the bill closed from closing day, on %s', (date) => {
    expect(isBillClosed(due, spMidnight(date), 25, 5)).toBe(true);
  });

  it('has a previous bill closed before its due date', () => {
    expect(isBillClosed(spMidnight('2026-10-05'), spMidnight('2026-10-04'), 25, 5)).toBe(true);
  });
});

describe('nearestClosedDueDate', () => {
  const card = { closingDay: 25, dueDay: 5 };

  it('skips the nearer due date when its bill is still open', () => {
    // Em 22/10 o vencimento de 05/11 está mais perto, mas só fecha em 25/10.
    expect(nearestClosedDueDate(card, spMidnight('2026-10-22'))).toEqual(spMidnight('2026-10-05'));
  });

  it('takes the nearest among the closed bills', () => {
    expect(nearestClosedDueDate(card, spMidnight('2026-10-28'))).toEqual(spMidnight('2026-11-05'));
  });
});

describe('closingDateOf', () => {
  it('finds the closing in the previous month, crossing the year', () => {
    expect(closingDateOf(spMidnightOf(2027, 0, 4), 25, 4)).toEqual(spMidnightOf(2026, 11, 25));
    expect(closingDateOf(spMidnightOf(2026, 11, 7), 28, 7)).toEqual(spMidnightOf(2026, 10, 28));
  });

  it('closes in the due month when due day is after closing day', () => {
    expect(closingDateOf(spMidnightOf(2026, 11, 10), 2, 10)).toEqual(spMidnightOf(2026, 11, 2));
  });

  it('ignores a due day clamped to the end of a short month', () => {
    expect(closingDateOf(spMidnightOf(2027, 1, 28), 15, 31)).toEqual(spMidnightOf(2027, 1, 15));
    expect(closingDateOf(spMidnightOf(2027, 2, 10), 31, 10)).toEqual(spMidnightOf(2027, 1, 28));
  });

  it.each([
    [25, 4],
    [28, 7],
    [2, 10],
    [10, 10],
    [31, 10],
    [15, 31],
  ])('inverts invoiceDueDate with closing %i and due %i', (closingDay, dueDay) => {
    for (let month = 0; month < 12; month++) {
      for (const day of [1, 10, 25, 27]) {
        const purchase = spMidnightOf(2027, month, day);
        const closing = closingDateOf(
          invoiceDueDate(purchase, closingDay, dueDay),
          closingDay,
          dueDay
        );
        const thisMonth = spMidnightOf(2027, month, closingDay);
        const expected =
          thisMonth.getTime() > purchase.getTime()
            ? thisMonth
            : spMidnightOf(2027, month + 1, closingDay);
        expect(closing).toEqual(expected);
      }
    }
  });
});

describe('dueClosingIn', () => {
  const start = spMidnightOf(2026, 11, 5);
  const end = spMidnightOf(2027, 0, 5);

  it('returns the due date of the bill closing inside the period', () => {
    expect(dueClosingIn({ closingDay: 25, dueDay: 4 }, start, end)).toEqual(
      spMidnightOf(2027, 0, 4)
    );
  });

  it('counts a closing on the turn day only in the period that starts on it', () => {
    expect(dueClosingIn({ closingDay: 5, dueDay: 15 }, start, end)).toEqual(
      spMidnightOf(2026, 11, 15)
    );
  });

  it('includes a closing on the last day when the next period starts on another day', () => {
    expect(
      dueClosingIn(
        { closingDay: 31, dueDay: 10 },
        spMidnightOf(2026, 11, 1),
        spMidnightOf(2026, 11, 31)
      )
    ).toEqual(spMidnightOf(2027, 0, 10));
  });

  it('returns null when no bill closes in the period', () => {
    expect(
      dueClosingIn(
        { closingDay: 20, dueDay: 28 },
        spMidnightOf(2026, 11, 1),
        spMidnightOf(2026, 11, 10)
      )
    ).toBeNull();
  });

  it('returns null for a card without closing or due day', () => {
    expect(dueClosingIn({ closingDay: null, dueDay: 4 }, start, end)).toBeNull();
    expect(dueClosingIn({ closingDay: 25, dueDay: null }, start, end)).toBeNull();
  });
});

describe('dueClosingIn over consecutive periods', () => {
  it.each([
    [5, 5],
    [1, 31],
    [15, 14],
  ])('gives each bill to exactly one period with periods %i to %i', (startDay, endDay) => {
    for (const closingDay of [4, 5, 14, 15, 28, 31]) {
      const dues = new Set<number>();
      for (let month = 1; month <= 13; month++) {
        const { startDate, endDate } = getFinancialPeriodForMonth(startDay, endDay, 2027, month);
        const due = dueClosingIn({ closingDay, dueDay: 10 }, startDate, endDate)!;
        const closing = closingDateOf(due, closingDay, 10).getTime();
        expect(closing).toBeGreaterThanOrEqual(startDate.getTime());
        expect(closing).toBeLessThanOrEqual(endDate.getTime());
        dues.add(due.getTime());
      }
      expect(dues.size).toBe(13);
    }
  });
});

describe('billDueDateFor', () => {
  const date = spMidnightOf(2026, 11, 26);

  it('returns the due date of the bill that receives a card purchase', () => {
    expect(billDueDateFor({ type: 'credit_card', closingDay: 25, dueDay: 4 }, date)).toEqual(
      spMidnightOf(2027, 1, 4)
    );
  });

  it('returns null for a checking account', () => {
    expect(billDueDateFor({ type: 'checking', closingDay: null, dueDay: null }, date)).toBeNull();
  });

  it('returns null for a card without closing or due day', () => {
    expect(billDueDateFor({ type: 'credit_card', closingDay: null, dueDay: 4 }, date)).toBeNull();
    expect(billDueDateFor({ type: 'credit_card', closingDay: 25, dueDay: null }, date)).toBeNull();
  });
});
