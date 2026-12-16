import { findCardIds } from '@modules/account';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { getTransactionListUseCase } from '@modules/transaction/use-cases/get-transaction-list.use-case';
import { listTransactionsPaginatedUseCase } from '@modules/transaction/use-cases/list-transactions-paginated.use-case';

jest.mock('@modules/account', () => ({ findCardIds: jest.fn() }));
jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/card-unposted.use-case');

const period = {
  id: 'dec',
  startDate: new Date('2026-12-05T03:00:00.000Z'),
  endDate: new Date('2027-01-05T03:00:00.000Z'),
};
const unposted = (accountId: string, amount: number, categoryId: string) => ({
  accountId,
  type: 'expense' as const,
  amount,
  category: { id: categoryId, name: categoryId },
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(findCardIds).mockResolvedValue(new Set(['a', 'b']));
  jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(period as never);
  jest
    .mocked(transactionRepository.findByUserId)
    .mockResolvedValue([{ accountId: 'chk', type: 'expense', amount: 1000 }] as never);
  jest
    .mocked(cardUnposted)
    .mockResolvedValue([
      unposted('a', 200, 'k'),
      unposted('a', 300, 'card-unposted'),
      unposted('b', 400, 'card-unposted'),
    ]);
});

describe('getTransactionListUseCase', () => {
  it('adds the unposted part of the bills closing in the period to the total', async () => {
    const list = await getTransactionListUseCase('u', { periodId: 'dec' });

    expect(financialPeriodService.getPeriodById).toHaveBeenCalledWith('dec', 'u');
    expect(cardUnposted).toHaveBeenCalledWith('u', period);
    expect(list.cardUnposted).toBe(900);
    expect(list.totalExpense).toBe(1900);
  });

  it('keeps only the unposted rows of the filtered account and category', async () => {
    const byAccount = await getTransactionListUseCase('u', { periodId: 'dec', accountId: 'a' });
    const byCategory = await getTransactionListUseCase('u', {
      periodId: 'dec',
      category: 'card-unposted',
    });

    expect(byAccount.cardUnposted).toBe(500);
    expect(byCategory.cardUnposted).toBe(700);
  });

  it('lists only the unposted part for the "Não detalhado" category', async () => {
    const list = await getTransactionListUseCase('u', {
      periodId: 'dec',
      category: 'card-unposted',
    });

    // A categoria não existe na tabela: a coluna é uuid e a busca quebraria.
    expect(transactionRepository.findByUserId).not.toHaveBeenCalled();
    expect(list.transactions).toEqual([]);
    expect(list.cardUnposted).toBe(700);
    expect(list.totalExpense).toBe(700);
  });

  it('returns an empty page for the "Não detalhado" category', async () => {
    const page = await listTransactionsPaginatedUseCase(
      'u',
      { limit: 10, offset: 10 },
      { category: 'card-unposted' }
    );

    expect(transactionRepository.findByUserIdPaginated).not.toHaveBeenCalled();
    expect(page.data).toEqual([]);
    expect(page.pagination).toMatchObject({ page: 2, limit: 10, total: 0 });
  });

  it('has no unposted part for income, a missing period or a list without period', async () => {
    const income = await getTransactionListUseCase('u', { periodId: 'dec', type: 'income' });
    const byDate = await getTransactionListUseCase('u', { startDate: period.startDate });
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(undefined);
    const missing = await getTransactionListUseCase('u', { periodId: 'other' });

    expect([income.cardUnposted, byDate.cardUnposted, missing.cardUnposted]).toEqual([0, 0, 0]);
    expect(missing.totalExpense).toBe(1000);
    expect(cardUnposted).not.toHaveBeenCalled();
  });
});
