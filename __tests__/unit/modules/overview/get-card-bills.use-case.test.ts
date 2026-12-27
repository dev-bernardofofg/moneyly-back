import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { getCardBillsUseCase } from '@modules/overview/use-cases/get-card-bills.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/bill-total.use-case');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

const card = (id: string, dueDay: number) => ({
  id,
  name: id,
  type: 'credit_card',
  closingDay: 25,
  dueDay,
  creditLimit: null,
});
const purchases = (accountId: string, total: number) => [
  { accountId, categoryId: 'k', categoryName: 'Compras', total },
];

beforeEach(() => {
  jest.useFakeTimers({ now: spMidnight('2027-01-02') });
  jest.resetAllMocks();
  jest.mocked(financialPeriodService.ensureCurrentPeriodExists).mockResolvedValue({
    id: 'period',
    startDate: spMidnight('2027-01-01'),
    endDate: spMidnight('2027-02-01'),
  } as never);
  jest
    .mocked(accountRepository.findActiveByUserId)
    .mockResolvedValue([card('a', 5), card('b', 10)] as never);
  jest.mocked(cardBillPaymentRepository.findByAccountIds).mockResolvedValue([]);
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([]);
  jest.mocked(projectedInstallments).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumCardBillByDue).mockResolvedValue([]);
});

afterEach(() => jest.useRealTimers());

describe('getCardBillsUseCase', () => {
  it('reads the purchases of each card by the due date of its bill', async () => {
    jest
      .mocked(transactionRepository.sumCardBillByAccountAndCategory)
      .mockImplementation(async (_userId, due, [accountId]) => {
        if (due.getTime() === spMidnight('2027-01-05').getTime())
          return purchases(accountId!, 1000);
        return purchases(accountId!, 2000);
      });

    const result = await getCardBillsUseCase('u');

    expect(transactionRepository.sumCardBillByAccountAndCategory).toHaveBeenCalledWith(
      'u',
      spMidnight('2027-01-05'),
      ['a']
    );
    expect(transactionRepository.sumCardBillByAccountAndCategory).toHaveBeenCalledWith(
      'u',
      spMidnight('2027-01-10'),
      ['b']
    );
    expect(result.total).toBe(3000);
    expect(financialPeriodService.findOrCreatePeriodForDate).not.toHaveBeenCalled();
  });

  it('returns the day the shown bill closes', async () => {
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([{ ...card('a', 7), closingDay: 28 }] as never);
    jest
      .mocked(transactionRepository.sumCardBillByDue)
      .mockResolvedValue([{ accountId: 'a', due: spMidnight('2027-01-07'), total: 1000 }]);
    jest.mocked(transactionRepository.sumCardBillByAccountAndCategory).mockResolvedValue([]);

    const [bill] = (await getCardBillsUseCase('u')).bills;

    expect(bill!.dueDate).toEqual(spMidnight('2027-01-07'));
    expect(bill!.closingDate).toEqual(spMidnight('2026-12-28'));
  });

  it('shows the bills that close in another period', async () => {
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue({
      id: 'previous',
      startDate: spMidnight('2026-12-05'),
      endDate: spMidnight('2027-01-05'),
    } as never);
    jest.mocked(transactionRepository.sumCardBillByAccountAndCategory).mockResolvedValue([]);

    const result = await getCardBillsUseCase('u', 'previous');

    // Fecham em 25/12: a que vence em 05/12 fechou no período anterior.
    expect(result.mode).toBe('period');
    expect(result.bills.map((bill) => [bill.accountId, bill.dueDate])).toEqual([
      ['a', spMidnight('2027-01-05')],
      ['b', spMidnight('2027-01-10')],
    ]);
  });

  it('lists one line per bill when a long period holds two closings of a card', async () => {
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue({
      id: 'long',
      startDate: spMidnight('2026-12-05'),
      endDate: spMidnight('2027-02-10'),
    } as never);
    jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([card('a', 5)] as never);
    jest
      .mocked(transactionRepository.sumCardBillByAccountAndCategory)
      .mockImplementation(async (_userId, due, [accountId]) =>
        purchases(accountId!, due.getTime() === spMidnight('2027-01-05').getTime() ? 1000 : 2000)
      );

    const result = await getCardBillsUseCase('u', 'long');

    expect(result.bills.map((bill) => bill.dueDate)).toEqual([
      spMidnight('2027-02-05'),
      spMidnight('2027-01-05'),
    ]);
    expect(result.total).toBe(3000);
  });

  it('shows the card without a bill in a short period with no closing', async () => {
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue({
      id: 'short',
      startDate: spMidnight('2026-12-05'),
      endDate: spMidnight('2026-12-20'),
    } as never);
    jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([card('a', 5)] as never);

    const result = await getCardBillsUseCase('u', 'short');

    expect(result.bills.map((bill) => [bill.accountId, bill.dueDate, bill.total])).toEqual([
      ['a', null, 0],
    ]);
    expect(result.bills[0]!.closingDate).toBeNull();
    expect(transactionRepository.sumCardBillByAccountAndCategory).not.toHaveBeenCalled();
  });
});
