import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { getCardBillHistoryUseCase } from '@modules/overview/use-cases/get-card-bill-history.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');

// Fecha dia 26 e vence dia 4: em 27/12 a fatura que recebe compras já é a de fevereiro.
const card = { id: 'c', type: 'credit_card', closingDay: 26, dueDay: 4, isActive: true };

const informed = (due: string, amount: number) => ({
  accountId: 'c',
  dueDate: spMidnight(due),
  amount,
  informedAt: spMidnight('2026-12-13'),
});
const paid = (due: string) => ({
  accountId: 'c',
  dueDate: spMidnight(due),
  source: 'manual',
  paidAt: spMidnight('2026-12-27'),
});

const historyOf = async () => (await getCardBillHistoryUseCase('u', 'c')).bills;
const duesOf = async () => (await historyOf()).map(({ dueDate }) => dueDate);

beforeEach(() => {
  jest.useFakeTimers({ now: spMidnight('2026-12-27') });
  jest.resetAllMocks();
  jest.mocked(accountRepository.findByIdAndUserId).mockResolvedValue(card as never);
  jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([]);
  jest.mocked(cardBillPaymentRepository.findByAccountIds).mockResolvedValue([]);
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([]);
  jest.mocked(transactionRepository.findBillLines).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumCardBillByDue).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumCardBillByDueAndCategory).mockResolvedValue([]);
});

afterEach(() => jest.useRealTimers());

describe('getCardBillHistoryUseCase', () => {
  it('lists an owed bill that only has an informed amount', async () => {
    jest
      .mocked(cardOpenBillRepository.findByUserId)
      .mockResolvedValue([informed('2027-01-04', 49446)] as never);

    const bills = await historyOf();

    expect(bills.map(({ dueDate, total }) => [dueDate, total])).toEqual([
      [spMidnight('2027-01-04'), 49446],
      [spMidnight('2027-02-04'), 0],
    ]);
  });

  it('goes up to an informed bill after the open one', async () => {
    jest
      .mocked(cardOpenBillRepository.findByUserId)
      .mockResolvedValue([informed('2027-04-04', 1000)] as never);

    expect(await duesOf()).toEqual(
      ['2027-02-04', '2027-03-04', '2027-04-04'].map((due) => spMidnight(due))
    );
  });

  it('keeps the twelve bill limits for informed amounts', async () => {
    jest
      .mocked(cardOpenBillRepository.findByUserId)
      .mockResolvedValue([informed('2024-01-04', 1000), informed('2030-01-04', 1000)] as never);

    const dues = await duesOf();

    expect([dues[0], dues.at(-1)]).toEqual([spMidnight('2026-02-04'), spMidnight('2028-02-04')]);
  });

  it('goes up to the first unpaid bill when the open one is already paid', async () => {
    jest
      .mocked(cardBillPaymentRepository.findByAccountIds)
      .mockResolvedValue([paid('2027-02-04'), paid('2027-03-04')] as never);

    expect(await duesOf()).toEqual(
      ['2027-02-04', '2027-03-04', '2027-04-04'].map((due) => spMidnight(due))
    );
  });

  // Fecha dia 5 e vence dia 12: em 27/12 a anterior à aberta (12/12) já venceu.
  it.each([
    ['covers', '2026-12-18', 10000],
    ['has not reached', '2026-12-01', 20000],
  ])('counts the past bill when the statement %s it', async (_, dataThrough, remaining) => {
    jest
      .mocked(accountRepository.findByIdAndUserId)
      .mockResolvedValue({ ...card, closingDay: 5, dueDay: 12 } as never);
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([
        { type: 'checking', dataThrough: spMidnight(dataThrough), openingBalanceDate: null },
      ] as never);
    jest.mocked(transactionRepository.findBillLines).mockResolvedValue([
      {
        accountId: 'c',
        title: 'Loja - Parcela 1/2',
        amount: 10000,
        externalId: 'nubank-pdf:installment',
        due: spMidnight('2026-12-12'),
        categoryId: 'k',
        categoryName: 'Compras',
      },
    ] as never);

    jest
      .mocked(transactionRepository.sumCardBillByDue)
      .mockResolvedValue([{ accountId: 'c', due: spMidnight('2026-12-12'), total: 10000 }]);

    const { installmentItems } = await getCardBillHistoryUseCase('u', 'c');

    expect(installmentItems).toMatchObject([{ remaining }]);
  });
});
