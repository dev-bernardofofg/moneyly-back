import { spDayString, spMidnight, spMidnightOf } from '@core/helpers/dates';
import {
  billCycleIn,
  billDueDateFor,
  billingDateFor,
  closingDateOf,
  duesClosingIn,
  dueDateInPeriod,
  invoiceDueDate,
  isBillClosed,
  nearestClosedDueDate,
  nearestDueDate,
  nextDueDate,
  rebilledDueDate,
} from '@modules/account/helpers/billing-date';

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

  it('moves a purchase on the clamped closing day of a short month to the next invoice', () => {
    expect(invoiceDueDate(spMidnight('2027-02-28'), 30, 10)).toEqual(spMidnight('2027-04-10'));
    expect(invoiceDueDate(spMidnight('2027-02-27'), 30, 10)).toEqual(spMidnight('2027-03-10'));
  });

  it('treats the closing day 31 of a 30 day month as the last day', () => {
    expect(invoiceDueDate(spMidnight('2026-04-30'), 31, 10)).toEqual(spMidnight('2026-06-10'));
    expect(invoiceDueDate(spMidnight('2026-04-29'), 31, 10)).toEqual(spMidnight('2026-05-10'));
  });

  it('behaves the same on the 29th of a leap year', () => {
    expect(invoiceDueDate(spMidnight('2028-02-29'), 30, 10)).toEqual(spMidnight('2028-04-10'));
    expect(invoiceDueDate(spMidnight('2028-02-28'), 30, 10)).toEqual(spMidnight('2028-03-10'));
  });
});

describe('billingDateFor', () => {
  it('keeps the transaction date for checking accounts', () => {
    const date = spMidnight('2026-09-10');
    expect(billingDateFor({ type: 'checking', closingDay: null, dueDay: null }, date)).toBe(date);
  });

  it('uses the bill due date for a card with closing and due day', () => {
    const card = { type: 'credit_card' as const, closingDay: 25, dueDay: 5 };
    expect(billingDateFor(card, spMidnight('2026-09-10'))).toEqual(spMidnight('2026-10-05'));
  });

  it('keeps the transaction date for a card without closing or due day', () => {
    const date = spMidnight('2026-09-10');
    const card = { type: 'credit_card' as const, closingDay: null, dueDay: 5 };
    expect(billingDateFor(card, date)).toBe(date);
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

describe('duesClosingIn', () => {
  const range = (start: string, end: string) => ({
    startDate: spMidnight(start),
    endDate: spMidnight(end),
  });
  const december = range('2026-12-05', '2027-01-05');
  const days = (dues: Date[]) => dues.map(spDayString);

  it('returns the due date of the bill closing inside the period', () => {
    expect(days(duesClosingIn({ closingDay: 25, dueDay: 4 }, december))).toEqual(['2027-01-04']);
  });

  it('counts a closing on the turn day only in the period that starts on it', () => {
    const card = { closingDay: 5, dueDay: 15 };
    expect(days(duesClosingIn(card, december))).toEqual(['2026-12-15']);
    expect(days(duesClosingIn(card, range('2027-01-05', '2027-02-05')))).toEqual(['2027-01-15']);
  });

  it('returns both bills of a long period', () => {
    const long = range('2026-12-05', '2027-02-10');
    expect(days(duesClosingIn({ closingDay: 25, dueDay: 4 }, long))).toEqual([
      '2027-01-04',
      '2027-02-04',
    ]);
  });

  it('returns no bill in a short period without a closing', () => {
    expect(duesClosingIn({ closingDay: 25, dueDay: 4 }, range('2026-12-05', '2026-12-20'))).toEqual(
      []
    );
  });

  it('includes a closing on day 31 and clamps it on short months', () => {
    const card = { closingDay: 31, dueDay: 10 };
    expect(days(duesClosingIn(card, range('2026-12-01', '2027-01-01')))).toEqual(['2027-01-10']);
    expect(days(duesClosingIn(card, range('2027-02-01', '2027-03-01')))).toEqual(['2027-03-10']);
  });

  it('gives each closing to exactly one period of a continuous timeline', () => {
    const card = { closingDay: 31, dueDay: 10 };
    const boundaries = [
      '2026-12-20',
      '2027-01-31',
      '2027-02-28',
      '2027-03-01',
      '2027-05-15',
      '2027-12-31',
      '2028-01-05',
    ];
    const periods = boundaries.slice(1).map((end, index) => range(boundaries[index]!, end));
    const closings = periods
      .flatMap((period) => duesClosingIn(card, period))
      .map((due) => spDayString(closingDateOf(due, 31, 10)));
    expect(closings).toEqual(
      Array.from({ length: 13 }, (_, month) => spDayString(spMidnightOf(2026, month + 11, 31)))
    );
  });

  it('returns nothing for a card without closing or due day', () => {
    expect(duesClosingIn({ closingDay: null, dueDay: 4 }, december)).toEqual([]);
    expect(duesClosingIn({ closingDay: 25, dueDay: null }, december)).toEqual([]);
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

describe('rebilledDueDate', () => {
  const days = (closingDay: number, dueDay: number) => ({ closingDay, dueDay });
  const rebilled = (due: string, before: [number, number], after: [number, number]) =>
    rebilledDueDate(spMidnight(due), days(...before), days(...after));

  it('keeps the due date when only the closing day changes on the same side of it', () => {
    expect(rebilled('2026-09-05', [25, 5], [5, 5])).toEqual(spMidnight('2026-09-05'));
  });

  it('changes only the day when the due day changes', () => {
    expect(rebilled('2026-10-05', [25, 5], [25, 15])).toEqual(spMidnight('2026-10-15'));
  });

  it('keeps the closing month when the due day crosses the closing day', () => {
    expect(rebilled('2026-10-05', [25, 5], [25, 28])).toEqual(spMidnight('2026-09-28'));
    expect(rebilled('2026-09-28', [25, 28], [25, 5])).toEqual(spMidnight('2026-10-05'));
    expect(rebilled('2027-01-05', [25, 5], [25, 28])).toEqual(spMidnight('2026-12-28'));
  });

  it('keeps the closing month when the closing day crosses the due day', () => {
    expect(rebilled('2026-09-05', [25, 5], [3, 5])).toEqual(spMidnight('2026-08-05'));
  });

  it('clamps to the last day of a short month', () => {
    expect(rebilled('2027-02-10', [1, 10], [1, 31])).toEqual(spMidnight('2027-02-28'));
  });

  it('reads the old closing of a day beyond the end of a short month', () => {
    // Fecha 31: o fechamento de fevereiro é o dia 28, e a fatura de 05/03 é a dele.
    expect(rebilled('2027-03-05', [31, 5], [31, 10])).toEqual(spMidnight('2027-03-10'));
    expect(rebilled('2027-03-05', [29, 5], [29, 10])).toEqual(spMidnight('2027-03-10'));
  });

  it('has no bill when either side lacks a day', () => {
    const due = spMidnight('2026-10-05');
    expect(rebilledDueDate(due, days(25, 5), { closingDay: null, dueDay: 5 })).toBeNull();
    expect(rebilledDueDate(due, { closingDay: 25, dueDay: null }, days(25, 5))).toBeNull();
  });
});

describe('billCycleIn', () => {
  const range = (start: string, end: string) => ({
    startDate: spMidnight(start),
    endDate: spMidnight(end),
  });
  const cycle = (closingDay: number, dueDay: number, start: string, end: string) => {
    const found = billCycleIn({ closingDay, dueDay }, range(start, end));
    return found && [found.startDate, found.endDate].map(spDayString);
  };

  it('runs from the previous closing to the one inside the period', () => {
    expect(cycle(25, 4, '2026-12-05', '2027-01-05')).toEqual(['2026-11-25', '2026-12-25']);
  });

  it('starts on the previous turn day when the bill closes on the period start', () => {
    expect(cycle(5, 15, '2026-12-05', '2027-01-05')).toEqual(['2026-11-05', '2026-12-05']);
  });

  it('clamps each closing to its own month, without drifting after February', () => {
    expect(cycle(31, 10, '2027-03-05', '2027-04-05')).toEqual(['2027-02-28', '2027-03-31']);
    expect(cycle(31, 10, '2027-02-05', '2027-03-05')).toEqual(['2027-01-31', '2027-02-28']);
  });

  it.each([
    ['no bill closes', '2026-12-20'],
    ['two bills close', '2027-02-10'],
  ])('is null when %s inside the period', (_, end) => {
    expect(cycle(25, 4, '2026-12-05', end)).toBeNull();
  });
});
