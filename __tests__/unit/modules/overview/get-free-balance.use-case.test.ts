import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { listAccountsUseCase } from '@modules/account-management/use-cases/account.use-cases';
import { getWindow } from '@modules/overview/helpers/free-balance-window';
import { findPreviousBalance } from '@modules/overview/use-cases/find-previous-balance.use-case';
import { getFreeBalanceUseCase } from '@modules/overview/use-cases/get-free-balance.use-case';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import { requireUser } from '@modules/user';

jest.mock('@modules/user', () => ({ requireUser: jest.fn() }));
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/account-management/use-cases/account.use-cases');
jest.mock('@modules/overview/helpers/free-balance-window');
jest.mock('@modules/overview/use-cases/find-previous-balance.use-case');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

const USER = '11111111-1111-1111-1111-111111111111';
const CARD = 'card-1';
const TODAY = new Date('2026-03-10T03:00:00.000Z');
const WINDOW_END = new Date('2026-03-31T03:00:00.000Z');
const DUE_IN_WINDOW = new Date('2026-03-25T03:00:00.000Z');
const DUE_AFTER_WINDOW = new Date('2026-04-05T03:00:00.000Z');

const checking = (currentBalance: number | null = 100000) => ({
  id: 'checking-1',
  type: 'checking',
  isDefault: true,
  currentBalance,
  freshness: 'fresh',
  dataThrough: null,
  openingBalanceDate: null,
});

const card = () => ({
  id: CARD,
  name: 'Nubank',
  type: 'credit_card',
  isDefault: false,
  currentBalance: null,
  freshness: 'fresh',
  dataThrough: null,
  openingBalanceDate: null,
});

const monthlyExpense = (amount: number, nextExecution: Date) => ({
  id: 'rec-1',
  title: 'Aluguel',
  type: 'expense',
  amount,
  frequency: 'monthly',
  dayOfMonth: 20,
  dayOfWeek: null,
  nextExecution,
  startDate: null,
  totalInstallments: null,
  executedInstallments: 0,
  accountId: 'checking-1',
  isActive: true,
});

const mockedAccounts = listAccountsUseCase as jest.Mock;
const mockedRecurring = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;
const mockedTransactions = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedPayments = cardBillPaymentRepository as jest.Mocked<typeof cardBillPaymentRepository>;
const mockedOpenBills = cardOpenBillRepository as jest.Mocked<typeof cardOpenBillRepository>;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(TODAY);
  (requireUser as jest.Mock).mockResolvedValue({ id: USER });
  mockedAccounts.mockResolvedValue([checking()]);
  mockedRecurring.findByUserId.mockResolvedValue([]);
  mockedOpenBills.findByUserId.mockResolvedValue([]);
  mockedTransactions.findLinkedSince.mockResolvedValue([]);
  mockedTransactions.sumCardBillByDue.mockResolvedValue([]);
  mockedPayments.findByAccountIds.mockResolvedValue([]);
  (projectedInstallments as jest.Mock).mockResolvedValue([]);
  (getWindow as jest.Mock).mockResolvedValue({ until: WINDOW_END, end: WINDOW_END });
  (findPreviousBalance as jest.Mock).mockResolvedValue(null);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('getFreeBalanceUseCase', () => {
  it('is the checking balance when nothing else is committed', async () => {
    const result = await getFreeBalanceUseCase(USER);

    expect(result.total).toBe(100000);
    expect(result.components).toEqual({
      accountsBalance: 100000,
      otherIncome: 0,
      recurringExpense: 0,
      cardBills: 0,
    });
    expect(result.nextPayment).toBeNull();
    expect(result.until).toBe(WINDOW_END.toISOString());
  });

  it('subtracts the recurring expenses that still fall inside the window', async () => {
    mockedRecurring.findByUserId.mockResolvedValue([
      monthlyExpense(20000, new Date('2026-03-20T03:00:00.000Z')),
    ] as never);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.components.recurringExpense).toBe(20000);
    expect(result.total).toBe(80000);
  });

  it('subtracts the card bills that are due inside the window and defers the later ones', async () => {
    mockedAccounts.mockResolvedValue([checking(), card()]);
    mockedTransactions.sumCardBillByDue.mockResolvedValue([
      { accountId: CARD, due: DUE_IN_WINDOW, total: 30000 },
      { accountId: CARD, due: DUE_AFTER_WINDOW, total: 12000 },
    ] as never);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.components.cardBills).toBe(30000);
    expect(result.committedAfter).toBe(12000);
    expect(result.total).toBe(70000);
  });

  it('leaves out a bill that is already paid', async () => {
    mockedAccounts.mockResolvedValue([checking(), card()]);
    mockedTransactions.sumCardBillByDue.mockResolvedValue([
      { accountId: CARD, due: DUE_IN_WINDOW, total: 30000 },
    ] as never);
    mockedPayments.findByAccountIds.mockResolvedValue([
      { accountId: CARD, dueDate: DUE_IN_WINDOW },
    ] as never);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.components.cardBills).toBe(0);
    expect(result.total).toBe(100000);
  });

  it('uses the amount the user informed instead of the imported one', async () => {
    mockedAccounts.mockResolvedValue([checking(), card()]);
    mockedTransactions.sumCardBillByDue.mockResolvedValue([
      { accountId: CARD, due: DUE_IN_WINDOW, total: 30000 },
    ] as never);
    mockedOpenBills.findByUserId.mockResolvedValue([
      { accountId: CARD, dueDate: DUE_IN_WINDOW, amount: 45000, informedAt: TODAY },
    ] as never);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.components.cardBills).toBe(45000);
    expect(result.informedBills).not.toBeNull();
  });

  it('lists events that add up to the total, pending past ones included', async () => {
    mockedAccounts.mockResolvedValue([
      { ...checking(), dataThrough: new Date('2026-03-01T03:00:00.000Z') },
      card(),
    ]);
    mockedRecurring.findByUserId.mockResolvedValue([
      { ...monthlyExpense(5000, new Date('2026-03-05T03:00:00.000Z')), dayOfMonth: 5 },
    ] as never);
    mockedTransactions.sumCardBillByDue.mockResolvedValue([
      { accountId: CARD, due: new Date('2026-03-05T03:00:00.000Z'), total: 7000 },
    ] as never);

    const result = await getFreeBalanceUseCase(USER);
    const sumOf = (kind: string) =>
      result.events
        .filter((event) => event.kind === kind)
        .reduce((total, event) => total + event.amount, 0);

    expect(sumOf('recurring_expense')).toBe(5000);
    expect(sumOf('card_bill')).toBe(7000);
    expect(result.total).toBe(
      result.components.accountsBalance +
        sumOf('income') -
        sumOf('recurring_expense') -
        sumOf('card_bill')
    );
    expect(result.events.map(({ name, accountId }) => [name, accountId])).toEqual(
      expect.arrayContaining([
        ['Aluguel', 'checking-1'],
        ['Nubank', CARD],
      ])
    );
  });

  it('joins the imported amount and a predicted charge of the same bill in one event', async () => {
    mockedAccounts.mockResolvedValue([checking(), { ...card(), closingDay: 20, dueDay: 25 }]);
    mockedRecurring.findByUserId.mockResolvedValue([
      {
        ...monthlyExpense(5000, new Date('2026-03-15T03:00:00.000Z')),
        dayOfMonth: 15,
        accountId: CARD,
      },
    ] as never);
    mockedTransactions.sumCardBillByDue.mockResolvedValue([
      { accountId: CARD, due: DUE_IN_WINDOW, total: 30000 },
    ] as never);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.events).toEqual([
      {
        date: DUE_IN_WINDOW.toISOString(),
        kind: 'card_bill',
        name: 'Nubank',
        amount: 35000,
        accountId: CARD,
      },
    ]);
    expect(result.components.cardBills).toBe(35000);
    expect(result.total).toBe(result.components.accountsBalance - result.events[0]!.amount);
  });

  it('returns the balance stored for the same day of the previous period', async () => {
    const previous = { date: '2026-02-10T03:00:00.000Z', total: 90000, confidence: 'high' };
    (findPreviousBalance as jest.Mock).mockResolvedValue(previous);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.previous).toEqual(previous);
    expect(findPreviousBalance).toHaveBeenCalledWith(USER, TODAY);
  });

  it('has low confidence without a salary or an opening balance', async () => {
    mockedAccounts.mockResolvedValue([checking(null)]);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.confidence).toBe('low');
    expect(result.components.accountsBalance).toBe(0);
  });

  // O mock respeita o "desde": pagamento antigo só aparece se a consulta recuar o bastante.
  const linkPayment = (date: string) =>
    mockedTransactions.findLinkedSince.mockImplementation(async (_userId, since) =>
      [{ recurringTransactionId: 'rec-1', date: new Date(date) }].filter(
        (row) => row.date.getTime() >= since.getTime()
      )
    );

  it('keeps the same total for a bill paid a day early and after its day', async () => {
    mockedRecurring.findByUserId.mockResolvedValue([
      monthlyExpense(20000, new Date('2026-03-20T03:00:00.000Z')),
    ] as never);
    linkPayment('2026-03-19T03:00:00.000Z');
    const totalOn = async (day: string) => {
      const now = new Date(`${day}T03:00:00.000Z`);
      jest.setSystemTime(now);
      mockedAccounts.mockResolvedValue([{ ...checking(80000), dataThrough: now }]);
      return (await getFreeBalanceUseCase(USER)).total;
    };

    expect(await totalOn('2026-03-19')).toBe(80000);
    expect(await totalOn('2026-03-21')).toBe(80000);
  });

  const paidOnCard = (dayOfMonth: number, nextExecution: string, dataThrough: string) => {
    mockedAccounts.mockResolvedValue([
      checking(),
      { ...card(), closingDay: 20, dueDay: 25, dataThrough: new Date(dataThrough) },
    ]);
    mockedRecurring.findByUserId.mockResolvedValue([
      {
        ...monthlyExpense(5000, new Date(nextExecution)),
        dayOfMonth,
        accountId: CARD,
      },
    ] as never);
    mockedTransactions.sumCardBillByDue.mockResolvedValue([
      { accountId: CARD, due: DUE_IN_WINDOW, total: 30000 },
    ] as never);
  };
  const inform = (informedAt: string) =>
    mockedOpenBills.findByUserId.mockResolvedValue([
      { accountId: CARD, dueDate: DUE_IN_WINDOW, amount: 30000, informedAt: new Date(informedAt) },
    ] as never);

  // Na véspera e no dia seguinte ao da cobrança, com a cobertura do cartão acompanhando.
  const cardBillsOn = async (day: string) => {
    jest.setSystemTime(new Date(`${day}T03:00:00.000Z`));
    paidOnCard(15, '2026-03-15T03:00:00.000Z', `${day}T03:00:00.000Z`);
    return (await getFreeBalanceUseCase(USER)).components.cardBills;
  };

  it('does not predict a card charge that is already paid', async () => {
    linkPayment('2026-03-14T03:00:00.000Z');

    expect(await cardBillsOn('2026-03-14')).toBe(30000);
    expect(await cardBillsOn('2026-03-16')).toBe(30000);
  });

  it('does not add a paid card charge on top of the informed bill', async () => {
    inform('2026-03-14T03:00:00.000Z');
    linkPayment('2026-03-14T03:00:00.000Z');

    expect(await cardBillsOn('2026-03-14')).toBe(30000);
    expect(await cardBillsOn('2026-03-16')).toBe(30000);
  });

  it('looks for payments back to the day of the oldest informed bill', async () => {
    jest.setSystemTime(new Date('2026-03-19T03:00:00.000Z'));
    // Informe bem anterior à cobertura do cartão: a cobrança de 05/03 conta desde ele.
    paidOnCard(5, '2026-03-05T03:00:00.000Z', '2026-03-18T03:00:00.000Z');
    inform('2026-02-25T03:00:00.000Z');
    linkPayment('2026-02-27T03:00:00.000Z');

    const result = await getFreeBalanceUseCase(USER);

    expect(result.components.cardBills).toBe(30000);
  });

  it.each([
    ['overdue before the coverage', '2026-02-05T03:00:00.000Z', []],
    [
      'already paid',
      '2026-03-25T03:00:00.000Z',
      [{ accountId: CARD, dueDate: new Date('2026-03-25T03:00:00.000Z') }],
    ],
  ])('does not look back to the inform of a bill %s', async (_label, due, payments) => {
    jest.setSystemTime(new Date('2026-03-19T03:00:00.000Z'));
    paidOnCard(5, '2026-03-05T03:00:00.000Z', '2026-03-18T03:00:00.000Z');
    mockedPayments.findByAccountIds.mockResolvedValue(payments as never);
    const without = await getFreeBalanceUseCase(USER);
    mockedTransactions.findLinkedSince.mockClear();
    mockedOpenBills.findByUserId.mockResolvedValue([
      {
        accountId: CARD,
        dueDate: new Date(due),
        amount: 90000,
        informedAt: new Date('2026-01-25T03:00:00.000Z'),
      },
    ] as never);

    const result = await getFreeBalanceUseCase(USER);

    expect(result.total).toBe(without.total);
    expect(result.events).toEqual(without.events);
    // Sem o informe velho: hoje menos os 7 dias da ligação.
    expect(mockedTransactions.findLinkedSince).toHaveBeenCalledWith(
      USER,
      new Date('2026-03-11T03:00:00.000Z')
    );
  });
});
