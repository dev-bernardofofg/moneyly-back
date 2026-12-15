import { BadRequestError } from '@core/errors';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { updateTransactionUseCase } from '@modules/transaction/use-cases/update-transaction.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/use-cases/account.use-cases');
jest.mock('@modules/financial-period');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/category/repositories/category.repository');

const mockedTransactions = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedRecurrences = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;
const mockedAccounts = accountRepository as jest.Mocked<typeof accountRepository>;
const mockedResolveAccount = resolveAccount as jest.MockedFunction<typeof resolveAccount>;
const mockedPeriods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const ID = '22222222-2222-2222-2222-222222222222';
const SALARY_ID = '33333333-3333-3333-3333-333333333333';
const CHECKING = { id: 'checking', type: 'checking' };
const CARD = { id: 'card', type: 'credit_card', closingDay: 25, dueDay: 5 };
const DATE = new Date('2026-10-04T03:00:00.000Z');
const SALARY = {
  id: SALARY_ID,
  type: 'income',
  frequency: 'monthly',
  dayOfMonth: 6,
  nextExecution: new Date('2026-11-06T03:00:00.000Z'),
};

const existing = (link: string | null, accountId = 'checking') => ({
  id: ID,
  type: 'income',
  accountId,
  date: DATE,
  recurringTransactionId: link,
});

beforeEach(() => {
  jest.resetAllMocks();
  mockedRecurrences.findById.mockResolvedValue(SALARY as never);
  mockedPeriods.findOrCreatePeriodForDate.mockResolvedValue('period' as never);
  mockedTransactions.update.mockResolvedValue({ id: ID } as never);
  mockedResolveAccount.mockImplementation((async (_user: string, accountId: string) =>
    accountId === CARD.id ? CARD : CHECKING) as never);
  mockedAccounts.findByIdAndUserId.mockImplementation((async (accountId: string) =>
    accountId === CARD.id ? CARD : CHECKING) as never);
});

describe('updateTransactionUseCase salary link', () => {
  it('refuses to link an income on a card', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue(existing(null, CARD.id) as never);

    await expect(
      updateTransactionUseCase(ID, USER_ID, { recurringTransactionId: SALARY_ID })
    ).rejects.toThrow(BadRequestError);
    expect(mockedTransactions.update).not.toHaveBeenCalled();
  });

  it('refuses to link and move to a card in the same update', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue(existing(null) as never);

    await expect(
      updateTransactionUseCase(ID, USER_ID, {
        recurringTransactionId: SALARY_ID,
        accountId: CARD.id,
      })
    ).rejects.toThrow(BadRequestError);
  });

  it('refuses to move an already linked income to a card', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue(existing(SALARY_ID) as never);

    await expect(updateTransactionUseCase(ID, USER_ID, { accountId: CARD.id })).rejects.toThrow(
      BadRequestError
    );
    expect(mockedTransactions.update).not.toHaveBeenCalled();
  });

  it('keeps the link on a checking account', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue(existing(null) as never);

    await updateTransactionUseCase(ID, USER_ID, { recurringTransactionId: SALARY_ID });

    expect(mockedTransactions.update).toHaveBeenCalled();
  });

  it('moves an income with no link to a card', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue(existing(null) as never);

    await updateTransactionUseCase(ID, USER_ID, { accountId: CARD.id });

    expect(mockedTransactions.update).toHaveBeenCalled();
  });

  it('moves a card income whose link is removed in the same update', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue(existing(SALARY_ID, CARD.id) as never);

    await updateTransactionUseCase(ID, USER_ID, { recurringTransactionId: null });

    expect(mockedTransactions.update).toHaveBeenCalled();
  });
});
