import { spMidnight } from '@core/helpers/dates';
import { billPaymentOutflowRepository } from '@modules/account/repositories/bill-payment-outflow.repository';
import { resolveAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { parseNubankBill } from '@modules/transaction/helpers/nubank-bill-parser';
import { extractPdfText, isPdf } from '@modules/transaction/helpers/pdf-text';
import {
  confirmTransactionImportUseCase,
  previewTransactionImportUseCase,
} from '@modules/transaction/use-cases/import-transactions.use-case';
import { findTransferMatches } from '@modules/transaction/use-cases/import-transfers.use-case';
import { salaryOfPendingRows } from '@modules/transaction/use-cases/salary-of-rows.use-case';
import { categoryRepository } from '@modules/category/repositories/category.repository';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';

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
jest.mock('@modules/transaction/helpers/inter-bill-parser');
jest.mock('@modules/transaction/helpers/nubank-bill-parser');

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

describe('confirmTransactionImportUseCase period', () => {
  it('settles the created rows after writing them', async () => {
    mockedTransactions.createManyImported.mockResolvedValue([{ id: 'created' }] as never);

    await confirm(CARD, { date: spMidnight('2026-10-04') });

    expect(mockedPeriods.settleRows).toHaveBeenCalledWith(USER_ID, ['created']);
  });
});

describe('confirmTransactionImportUseCase bill', () => {
  it('stores the PDF bill on the card due day, whatever the line date', async () => {
    // Vencimento empurrado pelo fim de semana: o PDF traz dia 7, o cartão vence dia 5.
    const row = await confirm(CARD, {
      date: spMidnight('2026-08-10'),
      billDueDate: spMidnight('2026-10-07'),
    });

    expect(row.billDueDate).toEqual(spMidnight('2026-10-05'));
    // Conta no fechamento da fatura gravada (05/10), não no da data da compra.
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-09-25')
    );
  });

  it('derives the bill from the purchase date on a card statement without due date', async () => {
    const row = await confirm(CARD, { date: spMidnight('2026-10-04') });

    expect(row.billDueDate).toEqual(spMidnight('2026-11-05'));
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-10-25')
    );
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
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-10-04')
    );
  });
});

describe('previewTransactionImportUseCase bill', () => {
  const preview = async (account: object) => {
    mockedResolveAccount.mockResolvedValue(account as never);
    jest.mocked(isPdf).mockReturnValue(true);
    jest.mocked(extractPdfText).mockResolvedValue('fatura');
    // Vencimento empurrado pelo fim de semana: o PDF traz dia 7, o cartão vence dia 5.
    jest.mocked(parseNubankBill).mockReturnValue({
      accountKey: 'nubank:cartao:1',
      dueDate: spMidnight('2026-10-07'),
      total: 1000,
      through: spMidnight('2026-09-28'),
      transactions: [
        {
          externalId: 'line-1',
          type: 'expense',
          title: 'Loja - Parcela 3/5',
          amount: 1000,
          date: spMidnight('2026-08-10'),
        },
      ],
    } as never);
    mockedTransactions.findImportedExternalIds.mockResolvedValue([]);
    mockedTransactions.findReconcileCandidates.mockResolvedValue([]);
    mockedTransactions.findRecentTitleCategories.mockResolvedValue([]);
    jest.mocked(categoryRepository.findByUserId).mockResolvedValue([]);
    jest.mocked(transferRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(billPaymentOutflowRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(findTransferMatches).mockResolvedValue(new Map());
    jest.mocked(salaryOfPendingRows).mockResolvedValue(new Map());

    await previewTransactionImportUseCase(USER_ID, 'JVBERi0x', 'account');
    return mockedTransactions.findReconcileCandidates.mock.calls[0]![2];
  };

  it('reconciles with the bill the confirmation will store', async () => {
    expect(await preview(CARD)).toEqual({ billDueDate: spMidnight('2026-10-05') });
    expect(mockedPeriods.findOrCreatePeriodForDate).not.toHaveBeenCalled();
  });

  it('reconciles by date on a card without closing day, which has no bill', async () => {
    expect(await preview({ ...CARD, closingDay: null })).toHaveProperty('start');
  });
});
