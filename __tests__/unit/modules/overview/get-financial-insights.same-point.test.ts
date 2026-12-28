import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { financialPeriodService } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { toSamePoint } from '@modules/overview/helpers/same-point';
import { getFinancialInsightsUseCase } from '@modules/overview/use-cases/get-financial-insights.use-case';
import { getPeriodProjectionUseCase } from '@modules/period-projection/use-cases/get-period-projection.use-case';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { projectedInstallments } from '@modules/transaction/use-cases/projected-installments.use-case';
import type { IAccountCut } from '@modules/transaction/transaction.types';

jest.mock('@modules/account/repositories/account.repository');
jest.mock('@modules/account/repositories/card-bill-payment.repository');
jest.mock('@modules/account/repositories/card-open-bill.repository');
// Só o serviço é mockado: o corte usa os helpers de data reais do módulo.
jest.mock('@modules/financial-period', () => ({
  ...jest.requireActual('@modules/financial-period'),
  financialPeriodService: { ensureCurrentPeriodExists: jest.fn(), getPeriodById: jest.fn() },
}));
jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/period-projection/use-cases/get-period-projection.use-case');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/bill-total.use-case');
jest.mock('@modules/transaction/use-cases/projected-installments.use-case');

const period = (id: string, start: string, end: string, transactionCount = 2) => ({
  id,
  startDate: spMidnight(start),
  endDate: spMidnight(end),
  transactionCount,
});
const december = period('dec', '2026-12-05', '2027-01-05');
const november = period('nov', '2026-11-05', '2026-12-05');
const october = period('oct', '2026-10-05', '2026-11-05');

const account = (id: string, type: string, day: string | null, isActive = true) => {
  let dataThrough: Date | null = null;
  if (day) dataThrough = spMidnight(day);
  return { id, type, dataThrough, isActive, closingDay: 25, dueDay: 5 };
};
const checking = (day: string | null) => account('chk', 'checking', day);
const savings = (day: string | null) => account('sav', 'savings', day);
const card = (day: string | null) => account('card', 'credit_card', day);
const typeOf: Record<string, 'checking' | 'savings'> = { chk: 'checking', sav: 'savings' };

type Row = readonly [periodId: string, date: string, accountId: string, total: number];
let rows: Row[] = [];

// Mesma regra da consulta: cada linha só entra se vier antes do corte da conta dela.
const sumByCuts = (periodId: string, cuts: IAccountCut[]) =>
  rows
    .filter(([id, date, accountId]) =>
      cuts.some(
        (cut) => id === periodId && cut.accountId === accountId && spMidnight(date) < cut.before
      )
    )
    .map(([, , accountId, total]) => ({
      accountId,
      type: 'expense' as const,
      accountType: typeOf[accountId] || ('credit_card' as const),
      total,
    }));

const storedAccounts = (...accounts: ReturnType<typeof account>[]) =>
  jest.mocked(accountRepository.findAllByUserId).mockResolvedValue(accounts as never);

const storedPeriods = (...periods: ReturnType<typeof period>[]) =>
  jest
    .mocked(financialPeriodRepository.findAllByUserWithTransactionCount)
    .mockResolvedValue(periods as never);

const samePointOf = async (periodId?: string) =>
  (await getFinancialInsightsUseCase('u', periodId)).spending.samePoint;

beforeEach(() => {
  jest.useFakeTimers({ now: spMidnight('2026-12-25') });
  jest.resetAllMocks();
  rows = [];
  jest.mocked(accountRepository.findActiveByUserId).mockResolvedValue([]);
  storedAccounts(checking('2026-12-20'), card('2026-12-10'));
  storedPeriods(december, november);
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([]);
  jest.mocked(projectedInstallments).mockResolvedValue([]);
  jest
    .mocked(financialPeriodService.ensureCurrentPeriodExists)
    .mockResolvedValue(december as never);
  jest
    .mocked(getPeriodProjectionUseCase)
    .mockResolvedValue({ projected: { recurringExpense: 0 } } as never);
  jest.mocked(transactionRepository.sumCardBillByDue).mockResolvedValue([]);
  jest.mocked(transactionRepository.sumByPeriodAndCategory).mockResolvedValue([]);
  jest.mocked(transactionRepository.findFirstCheckingExpenseDate).mockResolvedValue(null);
  jest.mocked(transactionRepository.findUsedAccounts).mockResolvedValue([]);
  jest
    .mocked(transactionRepository.sumFlowsInPeriodByCuts)
    .mockImplementation(async (_userId, periodId, cuts) => sumByCuts(periodId, cuts));
});

afterEach(() => jest.useRealTimers());

describe('same point of the previous period in the insights', () => {
  const cardBehind: Row[] = [
    ['nov', '2026-11-08', 'card', 10000],
    ['nov', '2026-11-12', 'chk', 30000],
    ['nov', '2026-11-15', 'card', 10000],
    ['dec', '2026-12-08', 'card', 10000],
    ['dec', '2026-12-12', 'chk', 30000],
  ];

  it('shows no false drop when the card statement is behind the checking one', async () => {
    rows = cardBehind;

    await expect(samePointOf()).resolves.toEqual({
      through: '2026-12-20T03:00:00.000Z',
      incomeDeltaPct: null,
      expenseDeltaPct: 0,
    });
  });

  it('would show a drop with these rows if every account shared the checking cut', () => {
    rows = cardBehind;
    const shared = (day: string) => [
      { accountId: 'chk', before: spMidnight(day) },
      { accountId: 'card', before: spMidnight(day) },
    ];

    const through = spMidnight('2026-12-20');

    const result = toSamePoint(
      {
        start: december.startDate,
        throughByAccount: new Map([
          ['chk', through],
          ['card', through],
        ]),
      },
      sumByCuts('dec', shared('2026-12-21')),
      sumByCuts('nov', shared('2026-11-21'))
    );

    expect(result?.expenseDeltaPct).toBe(-20);
  });

  it('cuts an account without statement at today', async () => {
    storedAccounts(checking('2026-12-09'), savings(null));
    rows = [
      ['nov', '2026-11-25', 'sav', 10000],
      // Depois do corte dos dois lados: 26/11 no período anterior.
      ['nov', '2026-11-26', 'sav', 90000],
      ['dec', '2026-12-25', 'sav', 12000],
    ];

    await expect(samePointOf()).resolves.toMatchObject({
      through: '2026-12-25T03:00:00.000Z',
      expenseDeltaPct: 20,
    });
  });

  it('does not date the comparison by an account without rows', async () => {
    storedAccounts(checking('2026-12-09'), savings(null));
    rows = [
      ['nov', '2026-11-08', 'chk', 10000],
      ['dec', '2026-12-08', 'chk', 12000],
    ];

    await expect(samePointOf()).resolves.toMatchObject({ through: '2026-12-09T03:00:00.000Z' });
  });

  // Fatura de dezembro (25/11 a 24/12) não importada: sem o corte por ciclo, a parcela antiga
  // passa no lado anterior e o gasto "cai".
  it.each([
    ['the day before its closing', '2026-11-24'],
    ['its closing day', '2026-11-25'],
  ])('shows no false drop with the card covered up to %s', async (_, day) => {
    storedAccounts(checking('2026-12-20'), card(day));
    rows = [
      ['nov', '2026-08-10', 'card', 40000],
      ['nov', '2026-11-01', 'card', 10000],
      ['nov', '2026-11-12', 'chk', 30000],
      ['dec', '2026-12-12', 'chk', 30000],
    ];

    await expect(samePointOf()).resolves.toEqual({
      through: '2026-12-20T03:00:00.000Z',
      incomeDeltaPct: null,
      expenseDeltaPct: 0,
    });
  });

  it('compares a partly covered bill, old installments on both sides', async () => {
    storedAccounts(card('2026-12-05'));
    rows = [
      ['nov', '2026-08-10', 'card', 20000],
      ['nov', '2026-11-04', 'card', 10000],
      // 11º dia do ciclo anterior: o atual só está coberto até o 11º (05/12).
      ['nov', '2026-11-05', 'card', 90000],
      ['dec', '2026-09-10', 'card', 20000],
      ['dec', '2026-11-28', 'card', 16000],
    ];

    await expect(samePointOf()).resolves.toMatchObject({
      through: '2026-12-05T03:00:00.000Z',
      expenseDeltaPct: 20,
    });
  });

  it('counts card rows dated before the start on both sides', async () => {
    storedAccounts(checking('2026-12-09'), card('2026-12-02'));
    rows = [
      ['nov', '2026-10-28', 'card', 10000],
      ['nov', '2026-11-03', 'card', 7000],
      ['nov', '2026-11-08', 'chk', 5000],
      ['dec', '2026-11-28', 'card', 12000],
      ['dec', '2026-12-04', 'card', 5000],
      ['dec', '2026-12-08', 'chk', 6000],
    ];

    await expect(samePointOf()).resolves.toMatchObject({
      through: '2026-12-09T03:00:00.000Z',
      expenseDeltaPct: 20,
    });
  });

  it('is null when only a card that stops before the period has rows', async () => {
    storedAccounts(checking('2026-12-09'), card('2026-12-02'));
    rows = [
      ['nov', '2026-10-28', 'card', 10000],
      ['dec', '2026-11-28', 'card', 12000],
    ];

    await expect(samePointOf()).resolves.toBeNull();
  });

  it('cuts a past period at its last day', async () => {
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(november as never);
    storedPeriods(november, october);
    storedAccounts(checking('2026-12-20'), card('2026-11-20'));
    rows = [
      ['oct', '2026-10-20', 'card', 10000],
      // 27º dia do ciclo anterior, como o 20/11 no atual.
      ['oct', '2026-10-21', 'card', 5000],
      ['oct', '2026-10-22', 'card', 90000],
      ['oct', '2026-11-03', 'chk', 10000],
      ['nov', '2026-11-20', 'card', 15000],
      ['nov', '2026-12-04', 'chk', 15000],
    ];

    await expect(samePointOf('nov')).resolves.toMatchObject({
      through: '2026-12-04T03:00:00.000Z',
      expenseDeltaPct: 20,
    });
  });

  it('counts the rows of a removed account', async () => {
    storedAccounts(checking('2026-12-20'), account('old', 'credit_card', '2026-12-10', false));

    await samePointOf();

    expect(transactionRepository.sumFlowsInPeriodByCuts).toHaveBeenCalledWith('u', 'dec', [
      { accountId: 'chk', before: spMidnight('2026-12-21') },
      { accountId: 'old', before: spMidnight('2026-12-11') },
    ]);
  });

  it('is null without rows on either side', async () => {
    await expect(samePointOf()).resolves.toBeNull();
  });

  it('takes the period right before, even without movement', async () => {
    storedPeriods(december, period('nov', '2026-11-05', '2026-12-05', 0), october);

    await samePointOf();

    expect(transactionRepository.sumFlowsInPeriodByCuts).toHaveBeenCalledWith(
      'u',
      'nov',
      expect.any(Array)
    );
  });

  it('reads no sums when asked to skip the same point', async () => {
    const insights = await getFinancialInsightsUseCase('u', undefined, { skipSamePoint: true });

    expect(insights.spending.samePoint).toBeNull();
    expect(transactionRepository.sumFlowsInPeriodByCuts).not.toHaveBeenCalled();
  });

  it.each([
    ['without a previous period', () => storedPeriods(december)],
    ['when every statement stops before the period', () => storedAccounts(checking('2026-12-01'))],
    ['when the only card has nothing of this cycle', () => storedAccounts(card('2026-11-24'))],
  ])('is null %s, without reading the sums', async (_, arrange) => {
    arrange();

    await expect(samePointOf()).resolves.toBeNull();
    expect(transactionRepository.sumFlowsInPeriodByCuts).not.toHaveBeenCalled();
  });
});

describe('history window of the insights', () => {
  const historyOf = async (periodId?: string) =>
    (await getFinancialInsightsUseCase('u', periodId)).history.map((item) => item.periodId);

  it('leaves out a future period that only has a projected installment', async () => {
    const january = period('jan', '2027-01-05', '2027-02-05', 0);
    storedPeriods(january, december, november);
    storedAccounts(card('2026-12-10'));
    jest
      .mocked(accountRepository.findActiveByUserId)
      .mockResolvedValue([card('2026-12-10')] as never);
    jest.mocked(projectedInstallments).mockResolvedValue([
      {
        accountId: 'card',
        due: spMidnight('2027-02-05'),
        amount: 20000,
        categoryId: 'k',
        categoryName: 'k',
      },
    ] as never);

    await expect(historyOf()).resolves.toEqual(['nov', 'dec']);
  });

  it('keeps the newer periods when an older one is selected', async () => {
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(october as never);
    storedPeriods(december, november, october);

    await expect(historyOf('oct')).resolves.toEqual(['oct', 'nov', 'dec']);
  });
});

describe('periods that cannot be compared in the insights', () => {
  const spent = (periodId: string, total: number) => ({
    periodId,
    type: 'expense' as const,
    accountType: 'checking' as const,
    categoryId: 'mercado',
    categoryName: 'mercado',
    total,
    count: 1,
  });
  // Saídas dos dois lados: sem a regra, o mesmo ponto teria o que comparar.
  const bothSides: Row[] = [
    ['nov', '2026-11-12', 'chk', 30000],
    ['dec', '2026-12-12', 'chk', 30000],
  ];
  const insightsOf = (periodId?: string, skipSamePoint?: boolean) =>
    getFinancialInsightsUseCase('u', periodId, { skipSamePoint });
  const statusOf = async (periodId?: string) =>
    (await insightsOf(periodId)).history.map(
      ({ periodId: id, comparable, dataThrough, isOpen }) => [id, comparable, dataThrough, isOpen]
    );
  const firstExpense = (day: string) =>
    jest
      .mocked(transactionRepository.findFirstCheckingExpenseDate)
      .mockResolvedValue(spMidnight(day));
  const used = (...periodIds: string[]) =>
    jest
      .mocked(transactionRepository.findUsedAccounts)
      .mockResolvedValue(periodIds.map((periodId) => ({ periodId, accountId: 'chk' })));

  it('leaves the open period and a partial first one out of the average', async () => {
    storedPeriods(december, november, october);
    firstExpense('2026-10-25');
    jest
      .mocked(transactionRepository.sumByPeriodAndCategory)
      .mockResolvedValue([spent('oct', 1000), spent('nov', 5000), spent('dec', 6000)]);

    await expect(statusOf()).resolves.toEqual([
      ['oct', false, null, false],
      ['nov', true, null, false],
      ['dec', false, null, true],
    ]);
    // Vale também para a prévia do Início, que pula o mesmo ponto.
    await expect(insightsOf(undefined, true)).resolves.toMatchObject({
      spending: { averageExpense: 5000, periodsCompared: 1, deltaPct: 20 },
      categories: [{ categoryId: 'mercado', averageAmount: 5000 }],
    });
    expect(transactionRepository.findFirstCheckingExpenseDate).toHaveBeenCalledWith('u', 'oct');
  });

  it('dates the closed period whose statement is behind', async () => {
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(november as never);
    storedPeriods(december, november, october);
    storedAccounts(checking('2026-11-20'));
    used('oct', 'nov', 'dec');

    await expect(statusOf('nov')).resolves.toEqual([
      ['oct', true, null, false],
      ['nov', false, spMidnight('2026-11-20'), false],
      ['dec', false, null, true],
    ]);
  });

  it('reads the status of all periods at once', async () => {
    storedPeriods(december, november, october);

    await insightsOf();

    expect(transactionRepository.findFirstCheckingExpenseDate).toHaveBeenCalledTimes(1);
    expect(transactionRepository.findUsedAccounts).toHaveBeenCalledTimes(1);
    expect(transactionRepository.findUsedAccounts).toHaveBeenCalledWith('u', ['oct', 'nov']);
    expect(accountRepository.findAllByUserId).toHaveBeenCalledTimes(1);
    expect(transactionRepository.sumByPeriodAndCategory).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['partial', () => firstExpense('2026-11-25')],
    // Fatura que fecha em 25/11 não importada: os dados do cartão param em 10/11.
    ['behind', () => storedAccounts(checking('2026-12-20'), card('2026-11-10'))],
  ])('has no same point when the previous period is %s', async (_, arrange) => {
    rows = bothSides;
    arrange();

    await expect(samePointOf()).resolves.toBeNull();
    expect(transactionRepository.sumFlowsInPeriodByCuts).not.toHaveBeenCalled();
  });

  it('reads and averages the periods of the average that are outside the window', async () => {
    const older = [
      period('may', '2026-05-05', '2026-06-05'),
      period('jun', '2026-06-05', '2026-07-05'),
      period('jul', '2026-07-05', '2026-08-05'),
      period('aug', '2026-08-05', '2026-09-05'),
      period('sep', '2026-09-05', '2026-10-05'),
    ];
    const july = older[2]!;
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(july as never);
    storedPeriods(december, november, october, ...[...older].reverse());
    const sums = [spent('may', 1000), spent('jun', 3000), spent('jul', 4000)];
    // Como a consulta: só volta o que foi pedido.
    jest
      .mocked(transactionRepository.sumByPeriodAndCategory)
      .mockImplementation(async (_userId, ids) => sums.filter((row) => ids.includes(row.periodId)));

    const insights = await insightsOf('jul');

    expect(insights.history.map((item) => item.periodId)).toEqual([
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ]);
    const [, ids] = jest.mocked(transactionRepository.sumByPeriodAndCategory).mock.calls[0]!;
    expect([...ids].sort()).toEqual(['aug', 'dec', 'jul', 'jun', 'may', 'nov', 'oct', 'sep']);
    expect(insights.spending).toMatchObject({ averageExpense: 2000, periodsCompared: 2 });
  });
});

describe('forecast of the open period in the history', () => {
  const spent = (periodId: string, total: number) => ({
    periodId,
    type: 'expense' as const,
    accountType: 'checking' as const,
    categoryId: 'market',
    categoryName: 'Mercado',
    total,
    count: 1,
  });
  const choose = (chosen: ReturnType<typeof period>) =>
    jest.mocked(financialPeriodService.getPeriodById).mockResolvedValue(chosen as never);

  beforeEach(() => {
    jest
      .mocked(getPeriodProjectionUseCase)
      .mockResolvedValue({ projected: { recurringExpense: 5000 } } as never);
    jest
      .mocked(transactionRepository.sumByPeriodAndCategory)
      .mockResolvedValue([spent('nov', 40000), spent('dec', 30000)]);
  });

  it('brings the upcoming expenses of the open period with a closed one chosen', async () => {
    choose(november);

    const { spending, history } = await getFinancialInsightsUseCase('u', 'nov');

    expect(history).toMatchObject([
      { periodId: 'nov', expense: 40000, projectedExpense: 40000 },
      { periodId: 'dec', expense: 30000, projectedExpense: 35000 },
    ]);
    expect(spending).toMatchObject({
      expense: 40000,
      upcomingExpense: 0,
      projectedExpense: 40000,
    });
    expect(getPeriodProjectionUseCase).toHaveBeenCalledTimes(1);
    expect(getPeriodProjectionUseCase).toHaveBeenCalledWith('u', 'dec');
  });

  it('forecasts the current period even with an older open one overlapping it', async () => {
    storedPeriods(december, period('overlap', '2026-11-20', '2026-12-31'), november);
    choose(november);

    const { history } = await getFinancialInsightsUseCase('u', 'nov');

    expect(history.at(-1)).toMatchObject({ periodId: 'dec', projectedExpense: 35000 });
    expect(getPeriodProjectionUseCase).toHaveBeenCalledWith('u', 'dec');
  });

  it('forecasts the current period and the future one that is chosen', async () => {
    const january = period('jan', '2027-01-05', '2027-02-05', 0);
    storedPeriods(january, december, november);
    choose(january);
    const byPeriod: Record<string, number> = { dec: 5000, jan: 9000 };
    jest
      .mocked(getPeriodProjectionUseCase)
      .mockImplementation(
        async (_userId, id) => ({ projected: { recurringExpense: byPeriod[id!] } }) as never
      );

    const { spending, history } = await getFinancialInsightsUseCase('u', 'jan');

    expect(history).toMatchObject([
      { periodId: 'nov', projectedExpense: 40000 },
      { periodId: 'dec', expense: 30000, projectedExpense: 35000 },
      { periodId: 'jan', expense: 0, projectedExpense: 9000 },
    ]);
    expect(spending).toMatchObject({ upcomingExpense: 9000, projectedExpense: 9000 });
  });

  it('reads no projection without the open period in the window', async () => {
    const april = period('apr', '2026-04-05', '2026-05-05');
    storedPeriods(
      december,
      november,
      october,
      period('sep', '2026-09-05', '2026-10-05'),
      period('aug', '2026-08-05', '2026-09-05'),
      period('jul', '2026-07-05', '2026-08-05'),
      period('jun', '2026-06-05', '2026-07-05'),
      period('may', '2026-05-05', '2026-06-05'),
      april
    );
    choose(april);

    const { history } = await getFinancialInsightsUseCase('u', 'apr');

    expect(history.map((entry) => entry.periodId)).not.toContain('dec');
    expect(getPeriodProjectionUseCase).not.toHaveBeenCalled();
  });
});
