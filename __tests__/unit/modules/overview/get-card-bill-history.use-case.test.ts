import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { getCardBillHistoryUseCase } from '@modules/overview/use-cases/get-card-bill-history.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/financial-period');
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
  jest.mocked(financialPeriodService.ensureCurrentPeriodExists).mockResolvedValue({
    id: 'period',
    startDate: spMidnight('2026-12-01'),
    endDate: spMidnight('2027-01-01'),
  } as never);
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

  const checkingThrough = (dataThrough: string) =>
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([
        { type: 'checking', dataThrough: spMidnight(dataThrough), openingBalanceDate: null },
      ] as never);
  const postedOn = (title: string, due: string) => ({
    accountId: 'c',
    title,
    amount: 10000,
    externalId: 'nubank-pdf:installment',
    due: spMidnight(due),
    categoryId: 'k',
    categoryName: 'Compras',
  });
  const postBills = (...lines: ReturnType<typeof postedOn>[]) => {
    jest.mocked(transactionRepository.findBillLines).mockResolvedValue(lines as never);
    jest
      .mocked(transactionRepository.sumCardBillByDue)
      .mockResolvedValue(lines.map(({ due }) => ({ accountId: 'c', due, total: 10000 })));
  };
  const remainingOf = async () =>
    (await getCardBillHistoryUseCase('u', 'c')).installmentItems.map(({ remaining }) => remaining);

  // Fecha dia 5 e vence dia 12: em 27/12 a anterior à aberta (12/12) já venceu.
  it.each([
    ['leaves out the past bill the statement covers', '2026-12-18', 10000],
    ['counts the past bill the statement has not reached', '2026-12-01', 20000],
  ])('%s', async (_, dataThrough, remaining) => {
    jest
      .mocked(accountRepository.findByIdAndUserId)
      .mockResolvedValue({ ...card, closingDay: 5, dueDay: 12 } as never);
    checkingThrough(dataThrough);
    postBills(postedOn('Loja - Parcela 1/2', '2026-12-12'));

    expect(await remainingOf()).toEqual([remaining]);
  });

  // Fechou em 26/12: a que recebe compras vence em 04/02, e a devida (04/12) está duas atrás.
  it('counts the owed bill even when it is two bills before the open one', async () => {
    checkingThrough('2026-12-03');
    postBills(
      postedOn('Loja - Parcela 1/3', '2026-12-04'),
      postedOn('Loja - Parcela 2/3', '2027-01-04')
    );

    expect(await remainingOf()).toEqual([30000]);
  });

  it('does not count a bill older than the ones the dashboard can owe', async () => {
    checkingThrough('2026-09-01');
    postBills(
      postedOn('Loja - Parcela 1/3', '2026-10-04'),
      postedOn('Loja - Parcela 2/3', '2026-11-04'),
      postedOn('Loja - Parcela 3/3', '2026-12-04')
    );

    expect(await remainingOf()).toEqual([20000]);
  });
});
