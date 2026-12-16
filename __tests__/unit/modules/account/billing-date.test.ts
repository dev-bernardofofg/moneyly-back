import { spDayString, spMidnight, spMidnightOf } from '@core/helpers/dates';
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
  rebilledDueDate,
} from '@modules/account/helpers/billing-date';
import { getCurrentFinancialPeriod } from '@modules/financial-period/helpers/financial-period';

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

describe('dueClosingIn', () => {
  const days = { financialDayStart: 5, financialDayEnd: 5 };
  const period = { startDate: spMidnightOf(2026, 11, 5) };

  it('returns the due date of the bill closing inside the period', () => {
    expect(dueClosingIn({ closingDay: 25, dueDay: 4 }, period, days)).toEqual(
      spMidnightOf(2027, 0, 4)
    );
  });

  it('counts a closing on the turn day only in the period that starts on it', () => {
    const card = { closingDay: 5, dueDay: 15 };
    expect(dueClosingIn(card, period, days)).toEqual(spMidnightOf(2026, 11, 15));
    expect(dueClosingIn(card, { startDate: spMidnightOf(2027, 0, 5) }, days)).toEqual(
      spMidnightOf(2027, 0, 15)
    );
  });

  it('includes a closing on day 31 in a 1 to 31 period', () => {
    expect(
      dueClosingIn(
        { closingDay: 31, dueDay: 10 },
        { startDate: spMidnightOf(2026, 11, 1) },
        { financialDayStart: 1, financialDayEnd: 31 }
      )
    ).toEqual(spMidnightOf(2027, 0, 10));
  });

  it('keeps a closing between the end day and the next start in the period', () => {
    expect(
      dueClosingIn({ closingDay: 4, dueDay: 15 }, period, {
        financialDayStart: 5,
        financialDayEnd: 3,
      })
    ).toEqual(spMidnightOf(2027, 0, 15));
  });

  it('returns null when no bill closes in the period', () => {
    expect(
      dueClosingIn(
        { closingDay: 31, dueDay: 10 },
        { startDate: spMidnightOf(2027, 1, 28) },
        { financialDayStart: 30, financialDayEnd: 30 }
      )
    ).toBeNull();
  });

  it('returns null for a card without closing or due day', () => {
    expect(dueClosingIn({ closingDay: null, dueDay: 4 }, period, days)).toBeNull();
    expect(dueClosingIn({ closingDay: 25, dueDay: null }, period, days)).toBeNull();
  });
});

describe('dueClosingIn over consecutive periods', () => {
  /** Quantos períodos devolvem cada um dos 12 fechamentos de 2027. */
  function countReturns(startDay: number, endDay: number, closingDay: number) {
    const card = { closingDay, dueDay: 10 };
    const days = { financialDayStart: startDay, financialDayEnd: endDay };
    // Dez/2026 a jan/2028: sobra um período de cada lado dos fechamentos conferidos.
    const periods = Array.from({ length: 14 }, (_, index) =>
      getCurrentFinancialPeriod(startDay, endDay, spMidnightOf(2027, index - 1, 15))
    );
    periods.slice(1).forEach((period, index) => {
      expect(period.startDate.getTime()).toBeGreaterThan(periods[index]!.startDate.getTime());
    });
    const returned = periods.map((period) => {
      const due = dueClosingIn(card, period, days);
      if (!due) return null;
      return closingDateOf(due, closingDay, card.dueDay).getTime();
    });
    return Array.from({ length: 12 }, (_, month) => {
      const closing = spMidnightOf(2027, month, closingDay);
      const times = returned.filter((time) => time === closing.getTime()).length;
      return { closing: spDayString(closing), times };
    });
  }

  it.each([
    [5, 5, 4],
    [5, 5, 28],
    [5, 5, 31],
    [1, 31, 4],
    [1, 31, 28],
    [1, 31, 31],
    [5, 3, 4],
    [5, 3, 28],
    [5, 3, 31],
    [1, 30, 4],
    [1, 30, 28],
    [1, 30, 31],
    [29, 28, 4],
    [29, 28, 28],
    [30, 30, 4],
    [30, 30, 28],
    [31, 30, 4],
    [31, 30, 28],
  ])(
    'gives each closing to exactly one period with days %i to %i, closing %i',
    (startDay, endDay, closingDay) => {
      const counts = countReturns(startDay, endDay, closingDay);
      expect(counts.filter(({ times }) => times !== 1)).toEqual([]);
    }
  );

  // Limite conhecido: dois fechamentos no mesmo período, e só o primeiro é devolvido.
  it.each([
    [29, 28, ['2027-02-28']],
    [30, 30, ['2027-02-28']],
    [31, 30, ['2027-02-28', '2027-04-30', '2027-06-30', '2027-09-30', '2027-11-30']],
  ])(
    'returns only the first of two closings with days %i to %i, closing 31',
    (startDay, endDay, dropped) => {
      const counts = countReturns(startDay, endDay, 31);
      expect(counts.filter(({ times }) => times > 1)).toEqual([]);
      expect(counts.filter(({ times }) => times === 0).map(({ closing }) => closing)).toEqual(
        dropped
      );
    }
  );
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
