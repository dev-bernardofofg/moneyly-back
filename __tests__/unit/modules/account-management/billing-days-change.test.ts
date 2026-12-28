import { spMidnight } from '@core/helpers/dates';
import type { Account, CardBillPayment } from '@infra/db/schema.types';
import { updateAccountUseCase } from '@modules/account-management/use-cases/account.use-cases';
import { rebilledDueDate } from '@modules/account/helpers/billing-date';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardLockRepository } from '@modules/account/repositories/card-lock.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { validateActiveAccount } from '@modules/account/validations/account.validation';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { lateStatementThrough } from '@modules/overview/helpers/comparable-periods';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-lock.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/account/validations/account.validation');
jest.mock('@modules/financial-period');
jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');

const mockedAccounts = accountRepository as jest.Mocked<typeof accountRepository>;
const mockedPayments = cardBillPaymentRepository as jest.Mocked<typeof cardBillPaymentRepository>;
const mockedOpenBills = cardOpenBillRepository as jest.Mocked<typeof cardOpenBillRepository>;
const mockedValidate = validateActiveAccount as jest.MockedFunction<typeof validateActiveAccount>;
const mockedTransactions = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedTimeline = financialPeriodRepository as jest.Mocked<typeof financialPeriodRepository>;

const USER_ID = '11111111-1111-1111-1111-111111111111';
const card = (closingDay: number, dueDay: number) =>
  ({ id: 'card', type: 'credit_card', closingDay, dueDay }) as Account;
const payment = (
  dueDate: string,
  source: 'manual' | 'import' = 'manual',
  paidAt = '2026-07-06'
) => ({
  id: `payment-${dueDate}`,
  userId: USER_ID,
  accountId: 'card',
  dueDate: spMidnight(dueDate),
  source,
  paidAt: spMidnight(paidAt),
  createdAt: spMidnight(paidAt),
});

// Pagamentos em memória: quem lê depois da troca enxerga as chaves novas, como no banco.
let payments: CardBillPayment[] = [];

const changeDays = async (before: Account, after: Account) => {
  mockedValidate.mockResolvedValue(before);
  mockedAccounts.update.mockResolvedValue(after);
  await updateAccountUseCase('card', USER_ID, {
    closingDay: after.closingDay!,
    dueDay: after.dueDay!,
  });
};
const isPaid = (due: Date) => payments.some((row) => row.dueDate.getTime() === due.getTime());

beforeEach(() => {
  jest.resetAllMocks();
  payments = [];
  mockedTransactions.findDatesByAccountId.mockResolvedValue([]);
  mockedOpenBills.findByUserId.mockResolvedValue([]);
  jest.mocked(cardLockRepository.withLock).mockImplementation(async (_account, work) => work());
  mockedTimeline.withTimelineLock.mockImplementation((async (
    _user: string,
    work: (tx: never) => Promise<unknown>
  ) => work({} as never)) as never);
  mockedPayments.findByAccountIds.mockImplementation(async () => payments);
  mockedPayments.replace.mockImplementation(async (_removed, added) => {
    payments = added;
  });
});

describe('billing days change with paid bills', () => {
  it.each([
    ['(25, 5) -> (3, 5)', card(25, 5), card(3, 5), '2026-08-05', '2026-09-05', '2026-07-05'],
    ['(3, 5) -> (25, 5)', card(3, 5), card(25, 5), '2026-07-05', '2026-08-05', '2026-08-05'],
  ])(
    'keeps the paid bill paid and the next one open: %s',
    async (_label, before, after, paidDue, openDue, movedDue) => {
      payments = [payment(paidDue)];

      await changeDays(before, after);

      expect(isPaid(rebilledDueDate(spMidnight(paidDue), before, after)!)).toBe(true);
      expect(isPaid(rebilledDueDate(spMidnight(openDue), before, after)!)).toBe(false);
      expect(payments).toEqual([{ ...payment(paidDue), dueDate: spMidnight(movedDue) }]);
    }
  );

  it('moves every payment at once, keeping source and payment date', async () => {
    // O vencimento novo de setembro é o antigo de agosto: a troca precisa sair de uma vez.
    const august = payment('2026-08-05', 'import', '2026-08-04');
    const september = payment('2026-09-05', 'manual', '2026-09-03');
    payments = [august, september];

    await changeDays(card(25, 5), card(3, 5));

    expect(mockedPayments.replace).toHaveBeenCalledTimes(1);
    expect(mockedPayments.replace.mock.calls[0]![0]).toEqual([august, september]);
    expect(payments).toEqual([
      { ...august, dueDate: spMidnight('2026-07-05') },
      { ...september, dueDate: spMidnight('2026-08-05') },
    ]);
  });

  it('writes the latest payment last when two fall on the same bill', async () => {
    // Sobra de uma troca antiga de dias: dois vencimentos no mesmo mês.
    const stale = payment('2026-10-05', 'import', '2026-10-01');
    const latest = payment('2026-10-15', 'manual', '2026-10-14');
    payments = [latest, stale];

    await changeDays(card(25, 15), card(25, 20));

    const due = spMidnight('2026-10-20');
    expect(payments).toEqual([
      { ...stale, dueDate: due },
      { ...latest, dueDate: due },
    ]);
  });

  it('still drops the informed amount of the paid bill', async () => {
    payments = [payment('2026-08-05')];
    mockedOpenBills.findByUserId.mockResolvedValue([
      {
        userId: USER_ID,
        accountId: 'card',
        amount: 80000,
        informedAt: spMidnight('2026-07-10'),
        dueDate: spMidnight('2026-08-05'),
      },
    ] as never);

    await changeDays(card(25, 5), card(25, 15));

    expect(mockedOpenBills.replace.mock.calls[0]![1]).toEqual([]);
    expect(payments[0]!.dueDate).toEqual(spMidnight('2026-08-15'));
  });
});

describe('billing days change with an imported bill', () => {
  const imported = (closingDay: number, dueDay: number, lastDue: string | null): Account => {
    let lastImportDueDate: Date | null = null;
    if (lastDue) lastImportDueDate = spMidnight(lastDue);
    return { ...card(closingDay, dueDay), lastImportDueDate };
  };
  const savedChanges = () => mockedAccounts.update.mock.calls.at(-1)![2];

  it.each([
    ['(28, 5) -> (8, 15)', card(8, 15), [28, 5], '2026-11-15'],
    ['(28, 5) -> (10, 18)', card(10, 18), [28, 5], '2026-11-18'],
    ['(25, 5) -> (3, 10)', card(3, 10), [25, 5], '2026-11-10'],
  ])('moves the imported bill with the card: %s', async (_label, after, [closing, due], moved) => {
    await changeDays(imported(closing!, due!, '2026-12-05'), after);

    expect(savedChanges().lastImportDueDate).toEqual(spMidnight(moved));
  });

  it('returns to the original bill when the days change back', async () => {
    await changeDays(imported(28, 5, '2026-12-05'), card(8, 15));
    const moved = savedChanges().lastImportDueDate!;

    await changeDays({ ...card(8, 15), lastImportDueDate: moved }, card(28, 5));

    expect(savedChanges().lastImportDueDate).toEqual(spMidnight('2026-12-05'));
  });

  it.each([
    ['there is no imported bill', imported(28, 5, null), card(8, 15)],
    ['the days stay the same', imported(28, 5, '2026-12-04'), card(28, 5)],
    [
      'the card had no days before',
      { ...imported(28, 5, '2026-12-04'), closingDay: null },
      card(8, 15),
    ],
  ])('keeps the stored date when %s', async (_label, before, after) => {
    await changeDays(before, after);

    expect(savedChanges()).not.toHaveProperty('lastImportDueDate');
  });

  it('leaves the card late for a bill of the new days that was never imported', async () => {
    const before = imported(28, 5, '2026-12-05');
    await changeDays(before, card(8, 15));
    // Como a linha fica no banco: o que não foi gravado continua o de antes.
    const account = {
      ...before,
      ...savedChanges(),
      isActive: true,
      dataThrough: spMidnight('2026-11-28'),
    } as Account;

    const late = lateStatementThrough({
      period: { startDate: spMidnight('2026-12-05'), endDate: spMidnight('2027-01-05') },
      accounts: [account],
      usedAccountIds: new Set<string>(),
    });

    expect(late).toEqual(spMidnight('2026-11-28'));
  });
});
