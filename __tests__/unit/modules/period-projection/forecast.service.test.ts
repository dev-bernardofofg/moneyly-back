import { getPeriodProjectionUseCase } from '@modules/period-projection/use-cases/get-period-projection.use-case';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
import { requireUser } from '@modules/user/validations/user.validation';
import { HttpError } from '@core/errors/http-error';
import { spMidnight } from '@core/helpers/dates';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';

jest.mock('@modules/financial-period');
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/recurring-transaction/repositories/recurring-transaction.repository');
jest.mock('@modules/user/validations/user.validation');
jest.mock('@modules/account/repositories/card-open-bill.repository');
jest.mock('@modules/transaction/use-cases/card-unposted.use-case');
jest.mock('@modules/transfer/repositories/transfer.repository', () => ({
  transferRepository: {
    findInRange: jest.fn().mockResolvedValue([]),
    findSince: jest.fn().mockResolvedValue([]),
  },
}));
jest.mock('@modules/account/repositories/account.repository', () => ({
  accountRepository: { findAllByUserId: jest.fn().mockResolvedValue([]) },
}));

const mockedPeriodSvc = financialPeriodService as jest.Mocked<typeof financialPeriodService>;
const mockedTxRepo = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedRecRepo = recurringTransactionRepository as jest.Mocked<
  typeof recurringTransactionRepository
>;

const USER = '11111111-1111-1111-1111-111111111111';
const day = 86400000;

function periodAround(now: Date) {
  return {
    id: '22222222-2222-2222-2222-222222222222',
    userId: USER,
    startDate: new Date(now.getTime() - 10 * day),
    endDate: new Date(now.getTime() + 10 * day),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
}

const recurrence = (overrides: Record<string, unknown>) => ({
  id: '33333333-3333-3333-3333-333333333333',
  title: 'Aluguel',
  type: 'expense',
  amount: 200,
  categoryId: '88888888-8888-8888-8888-888888888888',
  accountId: null,
  frequency: 'monthly',
  dayOfMonth: null,
  dayOfWeek: null,
  startDate: null,
  totalInstallments: null,
  executedInstallments: 0,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  (requireUser as jest.Mock).mockResolvedValue({ id: USER });
  jest.mocked(cardUnposted).mockResolvedValue([]);
  jest.mocked(cardOpenBillRepository.findByUserId).mockResolvedValue([]);
  mockedTxRepo.findLinkedSince.mockResolvedValue([]);
});

describe('getPeriodProjectionUseCase', () => {
  it('returns only period, realized and projected', async () => {
    const now = new Date();
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(periodAround(now) as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([
      { type: 'income', amount: 1000 },
      { type: 'expense', amount: 300 },
    ] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([]);

    const r = await getPeriodProjectionUseCase(USER);

    expect(Object.keys(r)).toEqual(['period', 'realized', 'projected']);
    expect(r.realized).toEqual({ income: 1000, expense: 300, balance: 700 });
    expect(r.projected).toEqual({ recurringIncome: 0, recurringExpense: 0, occurrences: [] });
  });

  it('counts the unposted part of the card bill in the realized expense', async () => {
    const now = new Date();
    const period = periodAround(now);
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(period as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([{ type: 'expense', amount: 300 }] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([]);
    jest
      .mocked(cardUnposted)
      .mockResolvedValue([
        { accountId: 'card', type: 'expense', amount: 500, category: { id: 'x', name: 'x' } },
      ]);

    const r = await getPeriodProjectionUseCase(USER);

    expect(cardUnposted).toHaveBeenCalledWith(USER, period);
    expect(r.realized.expense).toBe(800);
  });

  it('counts a future recurrence within the period window', async () => {
    const now = new Date();
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(periodAround(now) as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({ nextExecution: spMidnight(new Date(now.getTime() + 1 * day)) }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(1);
    expect(r.projected.recurringExpense).toBe(200);
  });

  it('counts an occurrence on the last day of the period', async () => {
    const now = new Date();
    const period = periodAround(now);
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(period as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({ frequency: 'yearly', nextExecution: new Date(period.endDate.getTime() - day) }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(1);
  });

  it('leaves an occurrence on the end date to the next period', async () => {
    const now = new Date();
    const period = periodAround(now);
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(period as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({ frequency: 'yearly', nextExecution: period.endDate }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(0);
  });

  it('does not project an execution already overdue', async () => {
    const now = new Date();
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(periodAround(now) as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({ nextExecution: spMidnight(new Date(now.getTime() - 2 * day)) }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(0);
  });

  it('keeps projecting an occurrence due today until it is materialized', async () => {
    const now = new Date();
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(periodAround(now) as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({ nextExecution: spMidnight(now) }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(1);
    expect(r.projected.recurringExpense).toBe(200);
  });

  it('ignores a recurrence with exhausted installments', async () => {
    const now = new Date();
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(periodAround(now) as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({
        nextExecution: spMidnight(new Date(now.getTime() + 1 * day)),
        totalInstallments: 3,
        executedInstallments: 3,
      }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(0);
  });

  it('does not double count a recurrence already materialized on the same date', async () => {
    const now = new Date();
    const executionDate = spMidnight(new Date(now.getTime() + day));
    const rec = recurrence({ nextExecution: executionDate });
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue(periodAround(now) as never);
    const paid = { type: 'expense', amount: 200, recurringTransactionId: rec.id };
    mockedTxRepo.findByPeriodId.mockResolvedValue([{ ...paid, date: executionDate }] as never);
    mockedTxRepo.findLinkedSince.mockResolvedValue([{ ...paid, date: executionDate }]);
    mockedRecRepo.findByUserId.mockResolvedValue([rec] as never);

    const r = await getPeriodProjectionUseCase(USER);

    expect(r.projected.occurrences).toHaveLength(0);
    expect(r.realized.expense).toBe(200);
  });

  it('ignores an occurrence paid in the previous period', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(new Date('2026-11-05T15:00:00.000Z'));
    const rec = recurrence({ nextExecution: spMidnight('2026-11-06') });
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue({
      ...periodAround(new Date()),
      startDate: spMidnight('2026-11-05'),
      endDate: spMidnight('2026-12-05'),
    } as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedTxRepo.findLinkedSince.mockResolvedValue([
      { recurringTransactionId: rec.id, date: spMidnight('2026-11-04') },
    ]);
    mockedRecRepo.findByUserId.mockResolvedValue([rec] as never);

    const r = await getPeriodProjectionUseCase(USER);
    jest.useRealTimers();

    expect(r.projected.occurrences).toHaveLength(0);
    expect(mockedTxRepo.findLinkedSince).toHaveBeenCalledWith(USER, spMidnight('2026-10-29'));
  });

  const projectOnCard = async (closingDay: number, dates: string[], informed: object[] = []) => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(new Date('2026-10-10T15:00:00.000Z'));
    const card = {
      id: '99999999-9999-9999-9999-999999999999',
      type: 'credit_card',
      isDefault: false,
      closingDay,
      dueDay: 10,
      openingBalance: 0,
      openingBalanceDate: null,
    };
    (accountRepository.findAllByUserId as jest.Mock).mockResolvedValueOnce([card]);
    jest
      .mocked(cardOpenBillRepository.findByUserId)
      .mockResolvedValue(informed.map((row) => ({ accountId: card.id, ...row })) as never);
    // Período de 5 a 5: o último dia já abre o seguinte.
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue({
      ...periodAround(new Date()),
      startDate: spMidnight('2026-10-05'),
      endDate: spMidnight('2026-11-05'),
    } as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue(
      dates.map((date) =>
        recurrence({
          id: date,
          accountId: card.id,
          frequency: 'yearly',
          nextExecution: spMidnight(date),
        })
      ) as never
    );

    const r = await getPeriodProjectionUseCase(USER);
    jest.useRealTimers();

    return r.projected.occurrences.map((o) => o.recurringTransactionId);
  };

  it('projects a card recurrence into the period its bill closes', async () => {
    // Fecha 12/10 (vence em novembro, fora do período) e 12/11.
    expect(await projectOnCard(12, ['2026-10-11', '2026-10-13'])).toEqual(['2026-10-11']);
  });

  it('does not add a card charge already inside the informed amount of its bill', async () => {
    // Fatura que fecha em 12/10 e vence em 10/11, informada depois da cobrança de 11/10.
    const informed = [
      {
        dueDate: spMidnight('2026-11-10'),
        amount: 100000,
        informedAt: new Date('2026-10-11T18:00:00.000Z'),
      },
    ];
    expect(await projectOnCard(12, ['2026-10-11'], informed)).toEqual([]);
  });

  it('adds a card charge made after the informed amount', async () => {
    const informed = [
      {
        dueDate: spMidnight('2026-11-10'),
        amount: 100000,
        informedAt: new Date('2026-10-10T12:00:00.000Z'),
      },
    ];
    expect(await projectOnCard(12, ['2026-10-11'], informed)).toEqual(['2026-10-11']);
  });

  it('leaves to the next period a bill closing on the turn day', async () => {
    // Cobrança de 20/10 num cartão que fecha no dia 5: a fatura fecha em 05/11.
    expect(await projectOnCard(5, ['2026-10-20'])).toEqual([]);
  });

  it('invents no occurrence for a recurrence that starts after the period', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(new Date('2026-11-05T15:00:00.000Z'));
    const now = new Date();
    const start = spMidnight('2027-01-20');
    mockedPeriodSvc.ensureCurrentPeriodExists.mockResolvedValue({
      ...periodAround(now),
      startDate: spMidnight('2026-11-01'),
      endDate: spMidnight('2026-11-30'),
    } as never);
    mockedTxRepo.findByPeriodId.mockResolvedValue([] as never);
    mockedRecRepo.findByUserId.mockResolvedValue([
      recurrence({
        type: 'income',
        amount: 500000,
        dayOfMonth: 20,
        startDate: start,
        nextExecution: start,
      }),
      recurrence({
        id: '44444444-4444-4444-4444-444444444444',
        dayOfMonth: 20,
        startDate: start,
        nextExecution: start,
      }),
    ] as never);

    const r = await getPeriodProjectionUseCase(USER);
    jest.useRealTimers();

    expect(r.projected).toEqual({ recurringIncome: 0, recurringExpense: 0, occurrences: [] });
  });

  it('invalid periodId → HttpError 404', async () => {
    mockedPeriodSvc.getPeriodById.mockResolvedValue(null as never);
    await expect(
      getPeriodProjectionUseCase(USER, '99999999-9999-9999-9999-999999999999')
    ).rejects.toThrow(HttpError);
  });
});
