import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { billPaymentOutflowRepository } from '@modules/account/repositories/bill-payment-outflow.repository';
import { resolveAccount, withResolvedAccount } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { parseInterBill } from '@modules/transaction/helpers/inter-bill-parser';
import { parseNubankBill } from '@modules/transaction/helpers/nubank-bill-parser';
import { parseNubankStatement } from '@modules/transaction/helpers/nubank-statement-parser';
import { parseOfx } from '@modules/transaction/helpers/ofx-parser';
import { extractPdfText, isPdf } from '@modules/transaction/helpers/pdf-text';
import { confirmTransactionImportUseCase } from '@modules/transaction/use-cases/confirm-transaction-import.use-case';
import { previewTransactionImportUseCase } from '@modules/transaction/use-cases/preview-transaction-import.use-case';
import { BadRequestError } from '@core/errors';
import { registerImportedBillPayments } from '@modules/transaction/use-cases/import-bill-payments.use-case';
import {
  assertTransferLink,
  assertTransferTarget,
  convertToTransfer,
  findTransferMatches,
} from '@modules/transaction/use-cases/import-transfers.use-case';
import { salaryOfPendingRows } from '@modules/transaction/use-cases/salary-of-rows.use-case';
import { validateIncomeRecurrence } from '@modules/transaction/validations/transaction.validation';
import { categoryRepository } from '@modules/category/repositories/category.repository';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/bill-payment-outflow.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/account/use-cases/account.use-cases');
jest.mock('@modules/category/repositories/category.repository');
jest.mock('@modules/financial-period');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transfer/repositories/transfer.repository');
jest.mock('@modules/transaction/use-cases/import-bill-payments.use-case');
jest.mock('@modules/transaction/use-cases/import-transfers.use-case');
jest.mock('@modules/transaction/use-cases/salary-of-rows.use-case');
jest.mock('@modules/transaction/validations/transaction.validation');
jest.mock('@modules/transaction/helpers/pdf-text');
jest.mock('@modules/transaction/helpers/inter-bill-parser');
jest.mock('@modules/transaction/helpers/nubank-bill-parser');
jest.mock('@modules/transaction/helpers/nubank-statement-parser');
jest.mock('@modules/transaction/helpers/ofx-parser');

const mockedTransactions = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedResolveAccount = resolveAccount as jest.MockedFunction<typeof resolveAccount>;
const mockedPeriods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;
const mockedRecurrences = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const TX = { tx: true } as never;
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
  jest
    .mocked(withResolvedAccount)
    .mockImplementation(async (userId, accountId, work) =>
      work(await mockedResolveAccount(userId, accountId))
    );
  mockedPeriods.findOrCreatePeriodForDate.mockResolvedValue('period' as never);
  mockedTransactions.createManyImported.mockResolvedValue([]);
  mockedTransactions.findLinkedSince.mockResolvedValue([]);
  mockedRecurrences.findByUserId.mockResolvedValue([]);
  mockedTransactions.runInTransaction.mockImplementation((work) => work(TX));
  jest.mocked(billPaymentOutflowRepository.findReconcileCandidates).mockResolvedValue([]);
  jest.mocked(transferRepository.findInRange).mockResolvedValue([]);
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

describe('confirmTransactionImportUseCase carried balance', () => {
  const confirmBill = (billTotal?: number) => {
    mockedResolveAccount.mockResolvedValue(CARD as never);
    return confirmTransactionImportUseCase(USER_ID, {
      accountId: 'card',
      accountKey: 'nubank:fatura:pj',
      through: spMidnight('2026-09-24'),
      billDueDate: spMidnight('2026-10-07'),
      billTotal,
      billPayments: [
        { externalId: 'carried', type: 'expense', amount: 1000, date: spMidnight('2026-09-02') },
      ],
      items: [],
    });
  };
  const key = { userId: USER_ID, accountId: 'card', dueDate: spMidnight('2026-10-05') };

  it('keeps the total of the bill, with the carried part apart', async () => {
    await confirmBill(51000);

    expect(cardOpenBillRepository.replace).toHaveBeenCalledWith(
      [key],
      [{ ...key, amount: 51000, carriedAmount: 1000, informedAt: spMidnight('2026-09-24') }],
      TX
    );
    // Fatura só com saldo anterior não tem linha que crie o período dela.
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-09-25')
    );
  });

  it('only drops the informed amount for a client that does not send the total', async () => {
    await confirmBill();

    expect(cardOpenBillRepository.replace).toHaveBeenCalledWith([key], [], TX);
  });
});

describe('previewTransactionImportUseCase bill', () => {
  let previewed: Awaited<ReturnType<typeof previewTransactionImportUseCase>>;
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
    mockedTransactions.findImportedOwners.mockResolvedValue([]);
    mockedTransactions.findReconcileCandidates.mockResolvedValue([]);
    mockedTransactions.findRecentTitleCategories.mockResolvedValue([]);
    jest.mocked(categoryRepository.findByUserId).mockResolvedValue([]);
    jest.mocked(transferRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(billPaymentOutflowRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(findTransferMatches).mockResolvedValue(new Map());
    jest.mocked(salaryOfPendingRows).mockResolvedValue(new Map());

    previewed = await previewTransactionImportUseCase(USER_ID, 'JVBERi0x', 'account');
    return mockedTransactions.findReconcileCandidates.mock.calls[0]![2];
  };

  it('reconciles with the bill the confirmation will store', async () => {
    expect(await preview(CARD)).toEqual({ billDueDate: spMidnight('2026-10-05') });
    expect(mockedPeriods.findOrCreatePeriodForDate).not.toHaveBeenCalled();
  });

  it('reconciles by date on a card without closing day, which has no bill', async () => {
    expect(await preview({ ...CARD, closingDay: null })).toHaveProperty('start');
  });

  it('covers the card up to the day before the bill closes, not the last purchase', async () => {
    await preview(CARD);

    expect(previewed.through).toEqual(spMidnight('2026-09-24'));
  });

  it('keeps the last purchase as coverage on a card without closing day', async () => {
    await preview({ ...CARD, closingDay: null });

    expect(previewed.through).toEqual(spMidnight('2026-09-28'));
  });
});

describe('previewTransactionImportUseCase long PDF', () => {
  it('shows the page limit message instead of the unrecognized PDF one', async () => {
    jest.mocked(isPdf).mockReturnValue(true);
    jest
      .mocked(extractPdfText)
      .mockRejectedValue(new BadRequestError('O PDF tem 400 páginas e o limite é 100.'));

    await expect(previewTransactionImportUseCase(USER_ID, 'JVBERi0x')).rejects.toThrow(
      'O PDF tem 400 páginas'
    );
  });
});

describe('previewTransactionImportUseCase reconcile source', () => {
  beforeEach(() => {
    jest.mocked(findTransferMatches).mockResolvedValue(new Map());
    jest.mocked(salaryOfPendingRows).mockResolvedValue(new Map());
  });

  const OFX_ID = '0260:123:old';
  const PDF_IDS = [
    'nubank-pdf:nubank:conta:98765-4:2026-12-06:expense:2000:uber:1',
    'inter-pdf:2026-12-06:2000:UBER:1',
    'nubank:conta:98765-4:rendimento:2026-12-07',
    'nubank:fatura:2026-12-07:ajuste',
  ];
  const stored = (id: string, externalId: string | null) => ({
    id,
    type: 'expense' as const,
    amount: 2000,
    date: spMidnight('2026-12-06'),
    externalId,
    recurringTransactionId: null,
  });
  const line = {
    externalId: 'new-line',
    type: 'expense' as const,
    title: 'IFOOD',
    amount: 2000,
    date: spMidnight('2026-12-08'),
  };

  const preview = async (
    fromPdf: boolean,
    candidates: ReturnType<typeof stored>[],
    row = line,
    activeAccounts: object[] = []
  ) => {
    const statement = {
      accountKey: 'nubank:conta:1',
      through: row.date,
      transactions: [row],
    };
    jest.mocked(isPdf).mockReturnValue(fromPdf);
    jest.mocked(extractPdfText).mockResolvedValue('extrato');
    jest.mocked(parseNubankStatement).mockReturnValue(statement);
    jest.mocked(parseOfx).mockReturnValue(statement);
    mockedResolveAccount.mockResolvedValue({ id: 'checking', type: 'checking' } as never);
    jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue(activeAccounts as never);
    mockedTransactions.findImportedOwners.mockResolvedValue([]);
    mockedTransactions.findReconcileCandidates.mockResolvedValue(candidates as never);
    mockedTransactions.findRecentTitleCategories.mockResolvedValue([]);
    jest.mocked(categoryRepository.findByUserId).mockResolvedValue([]);
    jest.mocked(transferRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(billPaymentOutflowRepository.findExternalIds).mockResolvedValue([]);

    const result = await previewTransactionImportUseCase(USER_ID, 'JVBERi0x', 'account');
    return result.items[0]!;
  };

  it('treats a line as new when the same amount came from another OFX file', async () => {
    expect(await preview(false, [stored('a', OFX_ID)])).toMatchObject({ status: 'new' });
  });

  it.each(PDF_IDS)('treats a PDF line as new next to the PDF id %s', async (externalId) => {
    expect(await preview(true, [stored('a', externalId)])).toMatchObject({ status: 'new' });
  });

  it.each(PDF_IDS)('flags an OFX line as imported next to the PDF id %s', async (externalId) => {
    expect(await preview(false, [stored('a', externalId)])).toMatchObject({ status: 'imported' });
  });

  it('flags a PDF line as imported when it came from OFX', async () => {
    expect(await preview(true, [stored('a', OFX_ID)])).toMatchObject({ status: 'imported' });
  });

  describe('bill payment already taken out of the account', () => {
    const payment = { ...line, title: 'Pagamento de fatura' };
    const outflow = (id: string, externalId: string, extra: object = {}) => ({
      id,
      amount: 2000,
      date: spMidnight('2026-12-06'),
      externalId,
      ...extra,
    });
    const previewPayment = (fromPdf: boolean, outflows: ReturnType<typeof outflow>[]) => {
      jest.mocked(billPaymentOutflowRepository.findReconcileCandidates).mockResolvedValue(outflows);
      return preview(fromPdf, [], payment);
    };

    it('flags the PDF line as imported when the payment came from OFX', async () => {
      expect(await previewPayment(true, [outflow('a', OFX_ID)])).toMatchObject({
        status: 'imported',
      });
    });

    it('flags the OFX line as imported when the payment came from PDF', async () => {
      expect(await previewPayment(false, [outflow('a', PDF_IDS[0]!)])).toMatchObject({
        status: 'imported',
      });
    });

    it('keeps a payment of the same amount that came in the same format', async () => {
      expect(await previewPayment(false, [outflow('a', OFX_ID)])).toMatchObject({
        status: 'bill_payment',
      });
    });

    it.each([
      ['another amount', { amount: 2001 }],
      ['another week', { date: spMidnight('2026-12-01') }],
    ])('keeps the payment next to one of %s', async (_case, extra) => {
      expect(await previewPayment(true, [outflow('a', OFX_ID, extra)])).toMatchObject({
        status: 'bill_payment',
      });
    });

    it('never takes a purchase of the same amount for the payment', async () => {
      jest
        .mocked(billPaymentOutflowRepository.findReconcileCandidates)
        .mockResolvedValue([outflow('a', OFX_ID)]);

      expect(await preview(true, [])).toMatchObject({ status: 'new' });
    });
  });

  describe('line already turned into a transfer', () => {
    const transfer = (extra: object = {}) => ({
      id: 'transfer',
      fromAccountId: 'checking',
      toAccountId: 'other',
      amount: 2000,
      date: spMidnight('2026-12-07'),
      fromExternalId: OFX_ID,
      toExternalId: null,
      ...extra,
    });
    const received = { fromAccountId: 'other', toAccountId: 'checking' };
    const previewNextTo = (fromPdf: boolean, stored: object, row: object = line) => {
      jest.mocked(transferRepository.findInRange).mockResolvedValue([stored] as never);
      return preview(fromPdf, [], row as typeof line);
    };

    it('flags the sent side as imported in the other format', async () => {
      expect(await previewNextTo(true, transfer())).toMatchObject({ status: 'imported' });
    });

    it('flags the received side as imported in the other format', async () => {
      const stored = transfer({ ...received, fromExternalId: null, toExternalId: OFX_ID });

      expect(await previewNextTo(true, stored, { ...line, type: 'income' })).toMatchObject({
        status: 'imported',
      });
    });

    it('flags money moved to savings as imported in the other format', async () => {
      const row = { ...line, title: 'Dinheiro guardado' };

      expect(await previewNextTo(true, transfer(), row)).toMatchObject({ status: 'imported' });
    });

    it.each([
      ['the same format', false, transfer()],
      ['the opposite direction', true, transfer({ ...received, toExternalId: OFX_ID })],
      ['two other accounts', true, transfer({ fromAccountId: 'third' })],
    ])('keeps the line as new next to a transfer of %s', async (_case, fromPdf, stored) => {
      expect(await previewNextTo(fromPdf, stored)).toMatchObject({ status: 'new' });
    });

    describe('typed by hand in the app', () => {
      const typed = { fromExternalId: null, toExternalId: null };

      it.each([
        ['sent', 'expense', transfer(typed)],
        ['received', 'income', transfer({ ...typed, ...received })],
        [
          'sent, with the other account imported',
          'expense',
          transfer({ ...typed, toExternalId: OFX_ID }),
        ],
      ])('offers to link the %s side', async (_case, type, stored) => {
        expect(await previewNextTo(false, stored, { ...line, type })).toMatchObject({
          status: 'possible_duplicate',
          duplicateOf: 'transfer',
          transferOf: null,
        });
      });

      it('offers to link money moved to savings instead of moving it again', async () => {
        const row = { ...line, title: 'Dinheiro guardado' };
        const savings = { id: 'other', type: 'savings' };
        jest.mocked(transferRepository.findInRange).mockResolvedValue([transfer(typed)] as never);

        expect(await preview(true, [], row, [savings])).toMatchObject({
          status: 'possible_duplicate',
          duplicateOf: 'transfer',
          savingsAccountId: null,
        });
      });
    });
  });

  describe('yield of overlapping statements', () => {
    const yieldId = (day: string) => `nubank:conta:98765-4:rendimento:${day}`;
    const yieldLine = {
      ...line,
      externalId: yieldId('2026-12-14'),
      type: 'income' as const,
      amount: 210,
      date: spMidnight('2026-12-14'),
    };
    const previewYield = async (
      previous: { externalId: string; amount: number }[],
      { amount = 210, candidates = [] as object[] } = {}
    ) => {
      mockedTransactions.findImportedYields.mockResolvedValue(previous);
      const statement = {
        accountKey: 'nubank:conta:98765-4',
        from: spMidnight('2026-12-01'),
        through: yieldLine.date,
        transactions: [{ ...yieldLine, amount }],
      };
      jest.mocked(isPdf).mockReturnValue(true);
      jest.mocked(extractPdfText).mockResolvedValue('extrato');
      jest.mocked(parseNubankStatement).mockReturnValue(statement);
      mockedResolveAccount.mockResolvedValue({ id: 'checking', type: 'checking' } as never);
      jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([]);
      mockedTransactions.findImportedOwners.mockResolvedValue([]);
      mockedTransactions.findReconcileCandidates.mockResolvedValue(candidates as never);
      mockedTransactions.findRecentTitleCategories.mockResolvedValue([]);
      jest.mocked(categoryRepository.findByUserId).mockResolvedValue([]);
      jest.mocked(transferRepository.findExternalIds).mockResolvedValue([]);
      jest.mocked(billPaymentOutflowRepository.findExternalIds).mockResolvedValue([]);

      const result = await previewTransactionImportUseCase(USER_ID, 'JVBERi0x', 'account');
      return result.items[0]!;
    };

    it('offers only the part of the yield not counted by an earlier statement', async () => {
      const item = await previewYield([{ externalId: yieldId('2026-12-07'), amount: 100 }]);

      expect(item).toMatchObject({ status: 'new', amount: 110, externalId: yieldId('2026-12-14') });
    });

    it('flags the yield as imported when an earlier statement already counted it all', async () => {
      const item = await previewYield([{ externalId: yieldId('2026-12-07'), amount: 210 }]);

      expect(item).toMatchObject({ status: 'imported', externalId: yieldId('2026-12-14') });
    });

    it('does not match the remaining part with an earlier yield of the same value', async () => {
      const earlier = {
        ...stored('earlier', yieldId('2026-12-07')),
        type: 'income' as const,
        amount: 110,
      };

      const item = await previewYield([{ externalId: yieldId('2026-12-07'), amount: 110 }], {
        amount: 220,
        candidates: [earlier],
      });

      expect(item).toMatchObject({ status: 'new', amount: 110 });
    });
  });

  it('offers salary to a transfer row without letting it compete for the suggestion', async () => {
    jest
      .mocked(findTransferMatches)
      .mockResolvedValue(new Map([['new-line', { transactionId: 't', accountId: 'other' }]]));
    const salaryOf = { recurringTransactionId: 'r' } as never;
    jest
      .mocked(salaryOfPendingRows)
      .mockResolvedValue(new Map([['new-line', { salaryOf, suggested: false }]]));

    const item = await preview(false, []);

    expect(item).toMatchObject({ status: 'transfer', salaryOf, salarySuggested: false });
    expect(jest.mocked(salaryOfPendingRows).mock.calls[0]![2]).toEqual([
      expect.objectContaining({ externalId: 'new-line', canSuggest: false }),
    ]);
  });

  it('matches the manual transaction instead of the same source one', async () => {
    const item = await preview(false, [stored('a', OFX_ID), stored('manual', null)]);

    expect(item).toMatchObject({ status: 'possible_duplicate', duplicateOf: 'manual' });
  });
});

describe('previewTransactionImportUseCase invalid rows', () => {
  const good = {
    externalId: 'good',
    type: 'expense' as const,
    title: 'Padaria',
    amount: 2000,
    date: spMidnight('2026-12-08'),
  };

  const preview = async (transactions: object[], discarded = 0) => {
    jest.mocked(isPdf).mockReturnValue(false);
    jest.mocked(parseOfx).mockReturnValue({
      accountKey: 'bank:1',
      through: good.date,
      transactions,
      discarded,
    } as never);
    mockedResolveAccount.mockResolvedValue({ id: 'checking', type: 'checking' } as never);
    jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([]);
    mockedTransactions.findImportedOwners.mockResolvedValue([]);
    mockedTransactions.findReconcileCandidates.mockResolvedValue([]);
    mockedTransactions.findRecentTitleCategories.mockResolvedValue([]);
    jest.mocked(categoryRepository.findByUserId).mockResolvedValue([]);
    jest.mocked(transferRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(billPaymentOutflowRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(findTransferMatches).mockResolvedValue(new Map());
    jest.mocked(salaryOfPendingRows).mockResolvedValue(new Map());

    return previewTransactionImportUseCase(USER_ID, 'JVBERi0x', 'account');
  };

  it('drops a row the confirmation would refuse and reports how many were dropped', async () => {
    const tooBig = { ...good, externalId: 'big', amount: 99999999999 };

    const result = await preview([tooBig, good], 2);

    expect(result.items.map((item) => item.externalId)).toEqual(['good']);
    expect(result.discardedRows).toBe(3);
  });

  it('refuses a file whose end date the confirmation would refuse', async () => {
    jest.mocked(isPdf).mockReturnValue(false);
    jest.mocked(parseOfx).mockReturnValue({
      accountKey: 'bank:1',
      through: spMidnight('2099-01-01'),
      transactions: [good],
    } as never);

    await expect(previewTransactionImportUseCase(USER_ID, 'JVBERi0x')).rejects.toThrow(
      'A data deve estar entre'
    );
  });

  it('refuses a file with more rows than the confirmation takes in one request', async () => {
    const rows = Array.from({ length: 2001 }, (_, index) => ({
      ...good,
      externalId: `row-${index}`,
    }));

    await expect(preview(rows)).rejects.toThrow('2000');
  });
});

describe('confirmTransactionImportUseCase atomic write', () => {
  const CHECKING = { id: 'account', type: 'checking' };
  const date = spMidnight('2026-10-01');
  const fresh = {
    externalId: 'fresh',
    type: 'expense' as const,
    title: 'Padaria',
    amount: 500,
    date,
    categoryId: 'category',
  };
  const link = {
    externalId: 'link',
    type: 'expense' as const,
    title: 'Loja',
    amount: 1000,
    date,
    duplicateOf: 'manual',
  };
  const transfer = {
    externalId: 'transfer',
    type: 'income' as const,
    title: 'Pix',
    amount: 2000,
    date,
    transferOf: 'other-side',
  };
  const run = (items: object[], billPayments: object[] = []) =>
    confirmTransactionImportUseCase(USER_ID, {
      accountId: 'account',
      accountKey: '0001:777',
      through: date,
      billPayments,
      items,
    } as never);

  beforeEach(() => {
    mockedResolveAccount.mockResolvedValue(CHECKING as never);
    mockedTransactions.createManyImported.mockResolvedValue([{ id: 'created' }] as never);
    mockedTransactions.findByIdAndUserId.mockResolvedValue({
      id: 'manual',
      accountId: 'account',
      type: 'expense',
    } as never);
    jest.mocked(registerImportedBillPayments).mockResolvedValue(0);
  });

  it('refuses a link to another account before writing anything', async () => {
    mockedTransactions.findByIdAndUserId.mockResolvedValue({
      id: 'manual',
      accountId: 'elsewhere',
      type: 'expense',
    } as never);

    await expect(run([fresh, link])).rejects.toThrow('não pertence a esta conta');

    expect(mockedTransactions.runInTransaction).not.toHaveBeenCalled();
    expect(mockedTransactions.createManyImported).not.toHaveBeenCalled();
    expect(accountRepository.recordImport).not.toHaveBeenCalled();
  });

  describe('link to a transfer typed in the app', () => {
    beforeEach(() => mockedTransactions.findByIdAndUserId.mockResolvedValue(null as never));

    it('gives the line id to the transfer with the same transaction', async () => {
      jest.mocked(transferRepository.linkImported).mockResolvedValue(true);

      const result = await run([link]);

      expect(assertTransferLink).toHaveBeenCalledWith(USER_ID, CHECKING, expect.any(Object));
      expect(transferRepository.linkImported).toHaveBeenCalledWith(
        'manual',
        USER_ID,
        { type: 'expense', externalId: 'link' },
        TX
      );
      expect(mockedTransactions.linkImported).not.toHaveBeenCalled();
      expect(result).toMatchObject({ linked: 1, transfers: 0 });
    });

    it('refuses a transfer that is not this line before writing anything', async () => {
      jest.mocked(assertTransferLink).mockRejectedValue(new BadRequestError('não pertence'));

      await expect(run([fresh, link])).rejects.toThrow('não pertence');

      expect(mockedTransactions.runInTransaction).not.toHaveBeenCalled();
    });
  });

  it('refuses a transfer whose other side is invalid before writing anything', async () => {
    jest.mocked(assertTransferTarget).mockRejectedValue(new BadRequestError('outra ponta'));

    await expect(run([fresh, transfer])).rejects.toThrow('outra ponta');

    expect(mockedTransactions.createManyImported).not.toHaveBeenCalled();
    expect(convertToTransfer).not.toHaveBeenCalled();
  });

  it('refuses two rows that claim the same other side', async () => {
    const again = { ...transfer, externalId: 'transfer-2' };

    await expect(run([transfer, again])).rejects.toThrow('Mais de uma linha');

    expect(mockedTransactions.createManyImported).not.toHaveBeenCalled();
  });

  it('writes rows, transfers, links, outflows and coverage with the same transaction', async () => {
    const payment = { externalId: 'out', type: 'expense', amount: 700, date };

    await run([fresh, link, transfer], [payment]);

    expect(mockedTransactions.createManyImported).toHaveBeenCalledWith(expect.any(Array), TX);
    expect(convertToTransfer).toHaveBeenCalledWith(
      USER_ID,
      CHECKING,
      expect.objectContaining({ externalId: 'transfer' }),
      TX
    );
    // O título foi escrito no app: sem a marca, a lista o trocaria pelo nome limpo.
    expect(mockedTransactions.linkImported).toHaveBeenCalledWith(
      'manual',
      USER_ID,
      expect.objectContaining({ titleEdited: true }),
      TX
    );
    expect(billPaymentOutflowRepository.createMany).toHaveBeenCalledWith(expect.any(Array), TX);
    expect(accountRepository.recordImport).toHaveBeenCalledWith(
      'account',
      USER_ID,
      expect.any(Object),
      TX
    );
  });

  it('settles rows and marks bill payments only after the transaction commits', async () => {
    const order: string[] = [];
    mockedTransactions.runInTransaction.mockImplementation(async (work) => {
      const result = await work(TX);
      order.push('commit');
      return result;
    });
    mockedPeriods.settleRows.mockImplementation(async () => void order.push('settle'));
    jest.mocked(registerImportedBillPayments).mockImplementation(async () => {
      order.push('payments');
      return 0;
    });

    await run([fresh]);

    expect(order).toEqual(['commit', 'settle', 'payments']);
  });

  it('records no coverage and settles nothing when a write fails', async () => {
    jest.mocked(convertToTransfer).mockRejectedValue(new Error('db'));

    await expect(run([fresh, transfer])).rejects.toThrow('db');

    expect(accountRepository.recordImport).not.toHaveBeenCalled();
    expect(mockedPeriods.settleRows).not.toHaveBeenCalled();
  });

  it('keeps the import when marking bill payments fails after the commit', async () => {
    jest.mocked(registerImportedBillPayments).mockRejectedValue(new Error('read failed'));

    await expect(run([fresh])).resolves.toMatchObject({ created: 1, billsPaid: 0 });
  });
});

describe('previewTransactionImportUseCase ids without the account', () => {
  const MINE = '11111111-1111-1111-1111-111111111111';
  const OTHER = '22222222-2222-2222-2222-222222222222';
  const UBER = 'inter-pdf:2026-09-01:1290:Uber:1';
  const line = {
    externalId: UBER,
    type: 'expense' as const,
    title: 'Uber',
    amount: 1290,
    date: spMidnight('2026-09-01'),
  };

  const preview = async (
    accountKey: string,
    owners: { externalId: string; accountId: string }[],
    bill = true
  ) => {
    jest.mocked(isPdf).mockReturnValue(bill);
    jest.mocked(extractPdfText).mockResolvedValue('fatura');
    const statement = {
      accountKey,
      through: line.date,
      transactions: [line],
      ...(bill ? { dueDate: spMidnight('2026-09-10'), total: null } : {}),
    };
    jest.mocked(parseInterBill).mockReturnValue(bill ? (statement as never) : null);
    jest.mocked(parseOfx).mockReturnValue(statement);
    mockedResolveAccount.mockResolvedValue({
      id: MINE,
      type: bill ? 'credit_card' : 'checking',
      closingDay: 1,
      dueDay: 10,
    } as never);
    jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([]);
    mockedTransactions.findImportedOwners.mockResolvedValue(owners);
    mockedTransactions.findReconcileCandidates.mockResolvedValue([]);
    mockedTransactions.findRecentTitleCategories.mockResolvedValue([]);
    jest.mocked(categoryRepository.findByUserId).mockResolvedValue([]);
    jest.mocked(transferRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(billPaymentOutflowRepository.findExternalIds).mockResolvedValue([]);
    jest.mocked(findTransferMatches).mockResolvedValue(new Map());
    jest.mocked(salaryOfPendingRows).mockResolvedValue(new Map());

    const result = await previewTransactionImportUseCase(USER_ID, 'JVBERi0x', MINE);
    return result.items[0]!;
  };

  it('imports the same card line of a second card instead of calling it imported', async () => {
    const item = await preview('inter:2222', [{ externalId: UBER, accountId: OTHER }]);

    expect(item).toMatchObject({ status: 'new', externalId: `${UBER}#${MINE}` });
  });

  it('still recognizes a line imported before the id carried the account', async () => {
    const item = await preview('inter:1111', [{ externalId: UBER, accountId: MINE }]);

    expect(item).toMatchObject({ status: 'imported', externalId: UBER });
  });

  it('recognizes the qualified line of the second card on the next preview', async () => {
    const owners = [
      { externalId: UBER, accountId: OTHER },
      { externalId: `${UBER}#${MINE}`, accountId: MINE },
    ];

    expect(await preview('inter:2222', owners)).toMatchObject({
      status: 'imported',
      externalId: `${UBER}#${MINE}`,
    });
  });

  it('qualifies an OFX without account number, whose ids repeat across banks accounts', async () => {
    const item = await preview('0001:unknown', [{ externalId: UBER, accountId: OTHER }], false);

    expect(item.externalId).toBe(`${UBER}#${MINE}`);
  });

  it('leaves an OFX that carries its account number untouched', async () => {
    const item = await preview('0001:777', [{ externalId: UBER, accountId: OTHER }], false);

    expect(item).toMatchObject({ status: 'imported', externalId: UBER });
  });
});

describe('confirmTransactionImportUseCase recurrence payment', () => {
  const CHECKING = { id: 'checking', type: 'checking', isDefault: true };
  const GYM = {
    id: 'gym',
    type: 'expense',
    frequency: 'monthly',
    isActive: true,
    accountId: null,
    amount: 10000,
    title: 'Academia Azul',
    statementKey: null,
    dayOfMonth: 10,
    nextExecution: spMidnight('2026-10-10'),
  };
  const payment = {
    externalId: 'gym-line',
    type: 'expense' as const,
    title: 'Academia Azul',
    amount: 10000,
    date: spMidnight('2026-10-08'),
    categoryId: 'category',
  };

  const run = async (account: { type: string }, items: object[]) => {
    mockedResolveAccount.mockResolvedValue(account as never);
    await confirmTransactionImportUseCase(USER_ID, {
      accountId: 'account',
      accountKey: account.type === 'credit_card' ? 'nubank:cartao:1' : 'nubank:conta:1',
      through: spMidnight('2026-10-09'),
      billPayments: [],
      items: items as never,
    });
    return mockedTransactions.createManyImported.mock.calls[0]![0];
  };

  beforeEach(() => {
    mockedRecurrences.findByUserId.mockResolvedValue([GYM] as never);
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([{ id: 'checking' }, { id: 'card' }] as never);
  });

  it('links the payment of a recurrence left on a deactivated account', async () => {
    mockedRecurrences.findByUserId.mockResolvedValue([{ ...GYM, accountId: 'closed' }] as never);

    const [row] = await run(CHECKING, [payment]);

    expect(row!.recurringTransactionId).toBe('gym');
  });

  it('links a checking payment without moving its period', async () => {
    const [row] = await run(CHECKING, [payment]);

    expect(row).toMatchObject({
      recurringTransactionId: 'gym',
      periodId: 'period',
      billDueDate: null,
    });
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-10-08')
    );
    expect(mockedTransactions.findLinkedSince).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-08-24')
    );
  });

  it('links a card purchase keeping its bill', async () => {
    mockedRecurrences.findByUserId.mockResolvedValue([{ ...GYM, accountId: 'card' }] as never);

    const [row] = await run(CARD, [payment]);

    expect(row).toMatchObject({
      recurringTransactionId: 'gym',
      billDueDate: spMidnight('2026-11-05'),
    });
    expect(mockedPeriods.findOrCreatePeriodForDate).toHaveBeenCalledWith(
      USER_ID,
      spMidnight('2026-10-25')
    );
  });

  it('leaves a purchase with another name unlinked', async () => {
    const [row] = await run(CHECKING, [{ ...payment, title: 'Academia Verde' }]);

    expect(row!.recurringTransactionId).toBeNull();
  });

  it('does not link an occurrence that already has a payment', async () => {
    mockedTransactions.findLinkedSince.mockResolvedValue([
      { recurringTransactionId: 'gym', date: spMidnight('2026-10-07') },
    ]);

    const [row] = await run(CHECKING, [payment]);

    expect(row!.recurringTransactionId).toBeNull();
  });

  it('keeps the salary link of an income untouched', async () => {
    jest
      .mocked(validateIncomeRecurrence)
      .mockResolvedValue({ dayOfMonth: 6, nextExecution: spMidnight('2026-10-06') } as never);

    const rows = await run(CHECKING, [
      { ...payment, externalId: 'pay', type: 'income', recurringTransactionId: 'salary' },
      payment,
    ]);

    expect(rows.map(({ recurringTransactionId }) => recurringTransactionId)).toEqual([
      'salary',
      'gym',
    ]);
  });

  describe('line that confirms an expense typed by hand', () => {
    const confirmation = {
      externalId: 'bank-line',
      type: 'expense' as const,
      title: 'Pix enviado - Loja Exemplo',
      amount: 10000,
      date: spMidnight('2026-10-06'),
      duplicateOf: 'manual',
    };
    const typed = {
      id: 'manual',
      accountId: 'checking',
      type: 'expense',
      title: 'Academia Azul',
      date: spMidnight('2026-10-05'),
      recurringTransactionId: null,
    };

    beforeEach(() => {
      mockedTransactions.findByIdAndUserId.mockResolvedValue(typed as never);
      mockedTransactions.linkImported.mockResolvedValue(true);
    });

    it('links it to the recurrence it pays, inside the transaction', async () => {
      await run(CHECKING, [confirmation]);

      expect(mockedTransactions.linkToRecurrence).toHaveBeenCalledWith(
        'manual',
        USER_ID,
        'gym',
        TX
      );
    });

    it('matches by the statement title too', async () => {
      mockedTransactions.findByIdAndUserId.mockResolvedValue({
        ...typed,
        title: 'Mensalidade',
      } as never);

      await run(CHECKING, [{ ...confirmation, title: 'Academia Azul' }]);

      expect(mockedTransactions.linkToRecurrence).toHaveBeenCalledTimes(1);
    });

    it('gives the occurrence to one line only', async () => {
      const rows = await run(CHECKING, [confirmation, payment]);

      const linked = rows.filter(({ recurringTransactionId }) => recurringTransactionId);
      expect(linked.length + mockedTransactions.linkToRecurrence.mock.calls.length).toBe(1);
    });

    it('leaves an entry that already pays a recurrence alone', async () => {
      mockedTransactions.findByIdAndUserId.mockResolvedValue({
        ...typed,
        recurringTransactionId: 'other',
      } as never);

      await run(CHECKING, [confirmation]);

      expect(mockedTransactions.linkToRecurrence).not.toHaveBeenCalled();
    });

    it('links nothing when the entry was confirmed by another send', async () => {
      mockedTransactions.linkImported.mockResolvedValue(false);

      await run(CHECKING, [confirmation]);

      expect(mockedTransactions.linkToRecurrence).not.toHaveBeenCalled();
    });
  });

  it('does not read the recurrences for a file without expenses', async () => {
    await run(CHECKING, [{ ...payment, type: 'income' }]);

    expect(mockedRecurrences.findByUserId).not.toHaveBeenCalled();
    expect(mockedTransactions.findLinkedSince).not.toHaveBeenCalled();
  });

  it('does not read the linked rows without a recurrence that can be paid', async () => {
    mockedRecurrences.findByUserId.mockResolvedValue([{ ...GYM, frequency: 'weekly' }] as never);

    await run(CHECKING, [payment]);

    expect(mockedTransactions.findLinkedSince).not.toHaveBeenCalled();
  });
});
