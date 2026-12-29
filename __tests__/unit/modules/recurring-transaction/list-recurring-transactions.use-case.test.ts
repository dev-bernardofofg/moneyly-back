import { spMidnight } from '@core/helpers/dates';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { listRecurringTransactionsUseCase } from '@modules/recurring-transaction/use-cases/list-recurring-transactions.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');

const mockedRepo = jest.mocked(recurringTransactionRepository);
const mockedTransactions = jest.mocked(transactionRepository);

const pagination = {
  page: 1,
  limit: 10,
  total: 2,
  totalPages: 1,
  hasNext: false,
  hasPrev: false,
};

const recurrence = (id: string, extra: object = {}) =>
  ({
    id,
    frequency: 'monthly',
    dayOfMonth: 10,
    nextExecution: spMidnight('2027-01-10'),
    ...extra,
  }) as never;

const page = (...data: never[]) =>
  mockedRepo.findByUserIdPaginated.mockResolvedValue({ data, pagination });

const paid = (recurringTransactionId: string, date: string) =>
  mockedTransactions.findLastLinked.mockResolvedValue([
    { recurringTransactionId, date: spMidnight(date), amount: 5750 },
  ]);

beforeEach(() => {
  jest.clearAllMocks();
  mockedTransactions.findLastLinked.mockResolvedValue([]);
});

describe('listRecurringTransactionsUseCase', () => {
  it('keeps the page order and fills lastPayment only where there is a linked entry', async () => {
    page(recurrence('b'), recurrence('a'));
    paid('a', '2026-12-09');

    const result = await listRecurringTransactionsUseCase('user-1', {});

    expect(mockedTransactions.findLastLinked).toHaveBeenCalledWith('user-1', ['b', 'a']);
    expect(result.pagination).toEqual(pagination);
    expect(result.data.map(({ id, lastPayment }) => ({ id, lastPayment }))).toEqual([
      { id: 'b', lastPayment: null },
      {
        id: 'a',
        lastPayment: {
          occurrenceDate: spMidnight('2026-12-10').toISOString(),
          date: spMidnight('2026-12-09').toISOString(),
          amount: 5750,
        },
      },
    ]);
  });

  it.each([
    ['a monthly entry far from any occurrence', {}, '2026-12-25'],
    ['a weekly recurrence', { frequency: 'weekly', dayOfMonth: null }, '2026-12-09'],
  ])('uses the entry date as the occurrence for %s', async (_label, extra, date) => {
    page(recurrence('a', extra));
    paid('a', date);

    const result = await listRecurringTransactionsUseCase('user-1', {});

    expect(result.data[0]!.lastPayment!.occurrenceDate).toBe(spMidnight(date).toISOString());
  });

  it.each([
    ['the next month', 1, '2026-11-30', '2026-12-01'],
    ['the clamped day of a short month', 31, '2026-12-02', '2026-11-30'],
  ])('reports the occurrence in %s', async (_label, dayOfMonth, date, occurrence) => {
    page(recurrence('a', { dayOfMonth }));
    paid('a', date);

    const result = await listRecurringTransactionsUseCase('user-1', {});

    expect(result.data[0]!.lastPayment!.occurrenceDate).toBe(spMidnight(occurrence).toISOString());
  });
});
