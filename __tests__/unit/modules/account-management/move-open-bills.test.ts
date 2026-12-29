import { spMidnight } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';
import type { OpenBillMove } from '@modules/account-management/account-management.types';
import { planOpenBillMove } from '@modules/account-management/helpers/move-open-bills';
import { billDueDateFor, rebilledDueDate } from '@modules/account/helpers/billing-date';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';

jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/financial-period');

const mockedOpenBills = cardOpenBillRepository as jest.Mocked<typeof cardOpenBillRepository>;
const mockedPayments = cardBillPaymentRepository as jest.Mocked<typeof cardBillPaymentRepository>;
const mockedPeriods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const card = (closingDay: number, dueDay: number) =>
  ({ id: 'card', type: 'credit_card', closingDay, dueDay }) as Account;
const informed = (dueDate: string, informedAt: string, amount = 80000) => ({
  userId: USER_ID,
  accountId: 'card',
  amount,
  informedAt: spMidnight(informedAt),
  dueDate: spMidnight(dueDate),
});
let move: OpenBillMove;
const written = () => move.added;

beforeEach(() => {
  jest.resetAllMocks();
  mockedPayments.findByAccountIds.mockResolvedValue([]);
});

describe('planOpenBillMove', () => {
  it('keeps the informed bill on the bill of the purchase of the same day', async () => {
    mockedOpenBills.findByUserId.mockResolvedValue([informed('2026-02-05', '2026-01-10')] as never);
    const before = card(25, 5);
    const after = card(5, 5);
    const purchaseBill = billDueDateFor(before, spMidnight('2026-01-10'))!;

    move = await planOpenBillMove(USER_ID, before, after);

    expect(rebilledDueDate(purchaseBill, before, after)).toEqual(spMidnight('2026-02-05'));
    expect(written()).toEqual([informed('2026-02-05', '2026-01-10')]);
  });

  it('keeps each informed bill in its closing month when the due day crosses the closing', async () => {
    mockedOpenBills.findByUserId.mockResolvedValue([
      informed('2026-02-28', '2026-02-10', 20000),
      informed('2026-01-31', '2026-01-27', 10000),
    ] as never);

    move = await planOpenBillMove(USER_ID, card(25, 31), card(25, 15));

    expect(written()).toEqual([
      informed('2026-02-15', '2026-01-27', 10000),
      informed('2026-03-15', '2026-02-10', 20000),
    ]);
    expect(mockedPeriods.findOrCreatePeriodForDate.mock.calls).toEqual([
      // Período do fechamento de cada fatura, não o do vencimento.
      [USER_ID, spMidnight('2026-01-25')],
      [USER_ID, spMidnight('2026-02-25')],
    ]);
  });

  it('writes the newest informed amount last when two land on the same bill', async () => {
    mockedOpenBills.findByUserId.mockResolvedValue([
      informed('2026-02-10', '2026-01-28', 30000),
      informed('2026-02-12', '2026-01-20', 10000),
    ] as never);

    move = await planOpenBillMove(USER_ID, card(25, 10), card(25, 15));

    // O replace grava em ordem com upsert: o último informe da mesma fatura prevalece.
    expect(written()).toEqual([
      informed('2026-02-15', '2026-01-20', 10000),
      informed('2026-02-15', '2026-01-28', 30000),
    ]);
  });

  it('keeps the carried balance on the moved bill', async () => {
    const carried = { ...informed('2026-02-05', '2026-01-10'), carriedAmount: 1000 };
    mockedOpenBills.findByUserId.mockResolvedValue([carried] as never);

    move = await planOpenBillMove(USER_ID, card(25, 5), card(25, 15));

    expect(written()).toEqual([{ ...carried, dueDate: spMidnight('2026-02-15') }]);
  });

  it('drops the informed amount of a paid bill', async () => {
    const paid = informed('2026-02-05', '2026-01-10');
    mockedOpenBills.findByUserId.mockResolvedValue([paid] as never);
    mockedPayments.findByAccountIds.mockResolvedValue([{ dueDate: paid.dueDate }] as never);

    move = await planOpenBillMove(USER_ID, card(25, 5), card(25, 15));

    expect(written()).toEqual([]);
  });
});
