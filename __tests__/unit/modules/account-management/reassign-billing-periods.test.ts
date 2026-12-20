import { spDayString, spMidnight } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import {
  applyBillingPeriods,
  planBillingPeriods,
} from '@modules/account-management/helpers/reassign-billing-periods';
import { billDueDateFor } from '@modules/account/helpers/billing-date';
import { financialPeriodService } from '@modules/financial-period';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');

const mockedTransactions = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedPeriods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const TX = {} as DbTransaction;
const card = (closingDay: number | null, dueDay: number) =>
  ({ id: 'card', type: 'credit_card', closingDay, dueDay }) as Account;
const row = (id: string, date: string, billDueDate: string | null) => ({
  id,
  date: spMidnight(date),
  billDueDate: billDueDate ? spMidnight(billDueDate) : null,
});
// O período de teste leva o dia que o definiu, para conferir o par gravado.
const billing = (day: string, billDueDate: string | null) => ({
  periodId: `period-${day}`,
  billDueDate: billDueDate ? spMidnight(billDueDate) : null,
});

const reassign = async (previous: Account, account: Account) => {
  const plan = await planBillingPeriods(USER_ID, previous, account);
  await applyBillingPeriods(TX, USER_ID, plan);
  return plan;
};

beforeEach(() => {
  jest.resetAllMocks();
  mockedPeriods.findOrCreatePeriodForDate.mockImplementation(
    (async (_user: string, date: Date) => `period-${spDayString(date)}`) as never
  );
});

describe('planBillingPeriods + applyBillingPeriods', () => {
  it('keeps the bill month of an installment dated two months before it', async () => {
    mockedTransactions.findDatesByAccountId.mockResolvedValue([
      row('installment', '2026-08-10', '2026-10-05'),
    ]);

    const plan = await reassign(card(25, 5), card(25, 15));

    expect(mockedTransactions.setBilling.mock.calls).toEqual([
      [USER_ID, ['installment'], billing('2026-09-25', '2026-10-15'), TX],
    ]);
    expect(plan.rowIds).toEqual(['installment']);
  });

  it('keeps the stored bill when only the closing day changes', async () => {
    // Pela data, a compra de 12/08 passaria para 05/10 com o fechamento 5.
    mockedTransactions.findDatesByAccountId.mockResolvedValue([
      row('purchase', '2026-08-12', '2026-09-05'),
    ]);

    await reassign(card(25, 5), card(5, 5));

    expect(mockedTransactions.setBilling.mock.calls).toEqual([
      [USER_ID, ['purchase'], billing('2026-08-05', '2026-09-05'), TX],
    ]);
  });

  it('puts a stored purchase and a new one of the same date on the same bill', async () => {
    mockedTransactions.findDatesByAccountId.mockResolvedValue([
      row('stored', '2026-09-10', '2026-10-05'),
    ]);
    const after = card(25, 28);

    await reassign(card(25, 5), after);

    const newPurchaseBill = billDueDateFor(after, spMidnight('2026-09-10'));
    expect(newPurchaseBill).toEqual(spMidnight('2026-09-28'));
    expect(mockedTransactions.setBilling.mock.calls).toEqual([
      [USER_ID, ['stored'], billing('2026-09-25', '2026-09-28'), TX],
    ]);
  });

  it('derives the bill from the date of a row without one', async () => {
    mockedTransactions.findDatesByAccountId.mockResolvedValue([
      row('legacy', '2026-10-04', null),
      row('installment', '2026-08-10', '2026-11-05'),
    ]);

    await reassign(card(25, 5), card(25, 15));

    expect(mockedTransactions.setBilling.mock.calls).toEqual([
      [USER_ID, ['legacy', 'installment'], billing('2026-10-25', '2026-11-15'), TX],
    ]);
  });

  it('follows the row date and stores no bill on a card without closing day', async () => {
    mockedTransactions.findDatesByAccountId.mockResolvedValue([row('legacy', '2026-10-04', null)]);

    await reassign(card(25, 5), card(null, 15));

    expect(mockedTransactions.setBilling.mock.calls).toEqual([
      [USER_ID, ['legacy'], billing('2026-10-04', null), TX],
    ]);
  });
});
