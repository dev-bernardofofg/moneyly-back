import { spMidnight } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import { settledDueDate } from '@modules/transaction/helpers/settled-due-date';
import { settleableBillTotal } from '@modules/transaction/use-cases/bill-total.use-case';

jest.mock('@modules/transaction/use-cases/bill-total.use-case');

// Fecha 26 e vence 2: em 18/12 a fatura de 02/01 (aberta) está mais perto que a de 02/12.
const card = { id: 'c', closingDay: 26, dueDay: 2 } as Account;
const closedDue = spMidnight('2026-12-02');
const openDue = spMidnight('2027-01-02');

const mockTotals = (closed: number | null, open: number | null) =>
  jest.mocked(settleableBillTotal).mockImplementation(async (_userId, _card, due) => {
    if (due.getTime() === closedDue.getTime()) return closed;
    if (due.getTime() === openDue.getTime()) return open;
    return 0;
  });

const pay = (date: string, amount: number) =>
  settledDueDate(
    'u',
    card,
    {
      type: 'income',
      amount,
      date: spMidnight(date),
    },
    []
  );

describe('settledDueDate', () => {
  it('settles the closed bill with a late payment made near the next due date', async () => {
    mockTotals(8000, 3000);

    expect(await pay('2026-12-18', 8500)).toEqual(closedDue);
  });

  it('does not settle with a partial late payment', async () => {
    mockTotals(8000, 3000);

    expect(await pay('2026-12-18', 5000)).toBeNull();
  });

  it('does not settle an empty closed bill when the open one is nearer', async () => {
    mockTotals(0, 3000);

    expect(await pay('2026-12-18', 3000)).toBeNull();
  });

  it('does not settle a closed bill whose total is only projected installments', async () => {
    mockTotals(null, 3000);

    expect(await pay('2026-12-18', 8500)).toBeNull();
  });
});
