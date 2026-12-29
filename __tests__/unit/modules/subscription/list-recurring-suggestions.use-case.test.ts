import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { resolveAccountId } from '@modules/account/use-cases/account.use-cases';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { listRecurringSuggestionsUseCase } from '@modules/subscription/use-cases/list-recurring-suggestions.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/use-cases/account.use-cases');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');

const mockedAccounts = jest.mocked(accountRepository);
const mockedDefault = jest.mocked(resolveAccountId);
const mockedRecurrences = jest.mocked(recurringTransactionRepository);
const mockedTransactions = jest.mocked(transactionRepository);

const charges = (title: string, accountId: string, dates: string[]) =>
  dates.map((date) => ({
    id: `${title}-${date}`,
    type: 'expense',
    title,
    amount: 5590,
    date: spMidnight(date),
    accountId,
    externalId: null,
    titleEdited: false,
    recurringTransactionId: null,
    category: { id: 'cat-1' },
  }));

const suggestFor = (rows: object[]) => {
  mockedTransactions.findByUserId.mockResolvedValue(rows as never);
  return listRecurringSuggestionsUseCase('user-1');
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(new Date('2026-12-28T15:00:00Z'));
  mockedAccounts.findActiveByUserId.mockResolvedValue([{ id: 'main', dataThrough: null }] as never);
  mockedDefault.mockResolvedValue('main');
  mockedRecurrences.findByUserId.mockResolvedValue([]);
});

afterEach(() => jest.useRealTimers());

describe('listRecurringSuggestionsUseCase', () => {
  it('does not suggest what a paused recurrence already covers', async () => {
    mockedRecurrences.findByUserId.mockResolvedValue([
      { title: 'Gym Club', statementKey: null, isActive: false },
    ] as never);

    const result = await suggestFor([
      ...charges('Gym Club', 'main', ['2026-11-10', '2026-12-10']),
      ...charges('Streaming Flix', 'main', ['2026-11-12', '2026-12-12']),
    ]);

    expect(mockedRecurrences.findByUserId).toHaveBeenCalledWith('user-1', true);
    expect(result.map(({ title }) => title)).toEqual(['Streaming Flix']);
  });

  it('does not suggest an old charge of a deactivated account', async () => {
    const result = await suggestFor(charges('Gym Club', 'closed', ['2026-09-10', '2026-10-10']));

    expect(result).toEqual([]);
  });

  it('moves a recent charge of a deactivated account to the default account', async () => {
    const result = await suggestFor([
      ...charges('Gym Club', 'closed', ['2026-11-10', '2026-12-10']),
      ...charges('Streaming Flix', 'main', ['2026-11-12', '2026-12-12']),
    ]);

    expect(mockedDefault).toHaveBeenCalledWith('user-1');
    expect(result.map(({ title, accountId }) => [title, accountId])).toEqual([
      ['Gym Club', 'main'],
      ['Streaming Flix', 'main'],
    ]);
  });
});
