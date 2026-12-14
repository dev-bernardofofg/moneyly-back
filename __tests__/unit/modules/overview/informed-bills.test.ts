import { spMidnight } from '@core/helpers/dates';
import {
  applyInformedBills,
  summarizeInformedBills,
} from '@modules/overview/helpers/informed-bills';

const due = spMidnight('2027-01-02');
const day = (date: string) => spMidnight(date);
const covered = day('2026-12-01');
const informed = [{ accountId: 'c', due, amount: 80000, informedAt: day('2026-12-13') }];
const total = (result: ReturnType<typeof applyInformedBills>) =>
  result.bills.reduce((sum, bill) => sum + bill.amount, 0);

describe('applyInformedBills', () => {
  it('uses the informed amount when it is higher than what is known', () => {
    const imported = [{ accountId: 'c', due, amount: 30000 }];

    const result = applyInformedBills(imported, [], informed);

    expect(total(result)).toBe(80000);
    expect(result.informedUsed).toEqual(informed);
  });

  it('uses what is known when it is higher', () => {
    const imported = [{ accountId: 'c', due, amount: 90000 }];

    const result = applyInformedBills(imported, [], informed);

    expect(total(result)).toBe(90000);
    expect(result.informedUsed).toEqual([]);
  });

  it('adds only the recurrences dated after the inform day', () => {
    const predicted = [
      { accountId: 'c', due, amount: 2000, date: day('2026-12-10'), covered },
      { accountId: 'c', due, amount: 1000, date: day('2026-12-13'), covered },
      { accountId: 'c', due, amount: 3000, date: day('2026-12-20'), covered },
    ];

    expect(total(applyInformedBills([], predicted, informed))).toBe(83000);
  });

  // O cartão pode ter extrato até depois do informe: a cobrança entre os dois dias ainda não entrou.
  it('keeps a recurrence that the card coverage already passed only for an informed bill', () => {
    const wider = day('2026-12-15');
    const predicted = [
      { accountId: 'c', due, amount: 2000, date: day('2026-12-10'), covered: wider },
      { accountId: 'c', due, amount: 4000, date: day('2026-12-14'), covered: wider },
      { accountId: 'x', due, amount: 70, date: day('2026-12-14'), covered: wider },
    ];

    expect(total(applyInformedBills([], predicted, informed))).toBe(84000);
  });

  it('leaves a bill without an informed amount untouched', () => {
    const imported = [{ accountId: 'x', due, amount: 500 }];
    const predicted = [{ accountId: 'x', due, amount: 70, date: day('2026-12-10'), covered }];

    expect(total(applyInformedBills(imported, predicted, informed))).toBe(80570);
  });

  it('does not apply an amount to another due date of the same card', () => {
    const imported = [{ accountId: 'c', due: spMidnight('2027-02-02'), amount: 500 }];

    expect(total(applyInformedBills(imported, [], informed))).toBe(80500);
  });

  it('does not add a projected installment on top of the informed amount', () => {
    const known = [
      { accountId: 'c', due, amount: 30000 },
      { accountId: 'c', due, amount: 20000 },
    ];

    expect(total(applyInformedBills(known, [], informed))).toBe(80000);
  });
});

describe('summarizeInformedBills', () => {
  // A data mais antiga é a que mostra que ainda há valor velho na soma.
  it('sums the informed amounts and keeps the oldest inform day', () => {
    const rows = [
      { accountId: 'a', due, amount: 1000, informedAt: day('2026-12-11') },
      { accountId: 'b', due, amount: 2000, informedAt: day('2026-12-10') },
      { accountId: 'c', due, amount: 3000, informedAt: day('2026-12-13') },
    ];

    expect(summarizeInformedBills(rows)).toEqual({
      amount: 6000,
      informedAt: day('2026-12-10').toISOString(),
    });
  });

  it('returns null without informed bills', () => {
    expect(summarizeInformedBills([])).toBeNull();
  });
});
