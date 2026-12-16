import { spMidnight } from '@core/helpers/dates';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { confirmTransactionImportUseCase } from '@modules/transaction/use-cases/import-transactions.use-case';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/bill-payment-outflow.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/account/use-cases/account.use-cases');
jest.mock('@modules/category/repositories/category.repository');
jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transfer/repositories/transfer.repository');
jest.mock('@modules/transaction/use-cases/import-bill-payments.use-case');
jest.mock('@modules/transaction/use-cases/import-transfers.use-case');
jest.mock('@modules/transaction/use-cases/salary-of-rows.use-case');
jest.mock('@modules/transaction/validations/transaction.validation');
jest.mock('@modules/transaction/helpers/pdf-text');

const mockedTransactions = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedResolveAccount = resolveAccount as jest.MockedFunction<typeof resolveAccount>;
const mockedPeriods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const CARD = { id: 'card', type: 'credit_card', closingDay: 25, dueDay: 5 };

const confirm = async (
  account: object,
  { date, billDueDate }: { date: Date; billDueDate?: Date }
) => {
  mockedResolveAccount.mockResolvedValue(account as never);
  const isCard = (account as { type: string }).type === 'credit_card';
  await confirmTransactionImportUseCase(USER_ID, {
    accountId: 'account',
    accountKey: isCard ? 'nubank:cartao:1' : 'nubank:conta:1',
    through: spMidnight('2026-10-01'),
    billDueDate,
    billPayments: [],
    items: [
      {
        externalId: 'line-1',
        type: 'expense',
        title: 'Loja - Parcela 3/5',
        amount: 1000,
        date,
        categoryId: 'category',
      },
    ],
  });
  return mockedTransactions.createManyImported.mock.calls[0]![0][0]!;
};

beforeEach(() => {
  jest.resetAllMocks();
  mockedPeriods.findOrCreatePeriodForDate.mockResolvedValue('period' as never);
  mockedTransactions.createManyImported.mockResolvedValue([]);
});

describe('confirmTransactionImportUseCase bill', () => {
  it('stores the PDF bill on the card due day, whatever the line date', async () => {
    // Vencimento empurrado pelo fim de semana: o PDF traz dia 7, o cartão vence dia 5.
    const row = await confirm(CARD, {
      date: spMidnight('2026-08-10'),
      billDueDate: spMidnight('2026-10-07'),
    });

    expect(row.billDueDate).toEqual(spMidnight('2026-10-05'));
    // O período segue como antes: pelo vencimento do arquivo.
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-10-07')
    );
  });

  it('derives the bill from the purchase date on a card statement without due date', async () => {
    const row = await confirm(CARD, { date: spMidnight('2026-10-04') });

    expect(row.billDueDate).toEqual(spMidnight('2026-11-05'));
  });

  it('stores no bill on a checking account', async () => {
    const row = await confirm(
      { id: 'checking', type: 'checking' },
      { date: spMidnight('2026-10-04') }
    );

    expect(row.billDueDate).toBeNull();
  });

  it('stores no bill for a card without closing day', async () => {
    const row = await confirm(
      { ...CARD, closingDay: null },
      { date: spMidnight('2026-10-04'), billDueDate: spMidnight('2026-10-07') }
    );

    expect(row.billDueDate).toBeNull();
  });
});
