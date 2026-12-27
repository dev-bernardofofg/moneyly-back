import { processUserSpendingAlert } from '@modules/notification/use-cases/process-spending-alerts.use-case';
import { notificationRepository } from '@modules/notification/repositories/notification.repository';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { userRepository } from '@modules/user';
import { expectedIncomeForPeriod } from '@modules/period-projection/helpers/expected-income';
import { cardUnposted } from '@modules/transaction/use-cases/card-unposted.use-case';
import { spMidnight } from '@core/helpers/dates';

jest.mock('@modules/notification/repositories/notification.repository');
jest.mock('@modules/notification/services/push.service', () => ({
  sendPushToUser: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@modules/financial-period');
jest.mock('@modules/account/repositories/account.repository', () => ({
  accountRepository: { findAllByUserId: jest.fn().mockResolvedValue([]) },
}));
jest.mock('@modules/transaction/repositories/transaction.repository');
jest.mock('@modules/transaction/use-cases/card-unposted.use-case');
jest.mock('@modules/user');
jest.mock('@modules/period-projection/helpers/expected-income', () => ({
  expectedIncomeForPeriod: jest.fn(),
}));

const mockedRepo = notificationRepository as jest.Mocked<typeof notificationRepository>;
const mockedPeriod = financialPeriodService as jest.Mocked<typeof financialPeriodService>;
const mockedTx = transactionRepository as jest.Mocked<typeof transactionRepository>;
const mockedUser = userRepository as jest.Mocked<typeof userRepository>;
const mockedIncome = expectedIncomeForPeriod as jest.MockedFunction<typeof expectedIncomeForPeriod>;

const USER = '11111111-1111-1111-1111-111111111111';
const PERIOD = { id: '22222222-2222-2222-2222-222222222222' };
const PERIOD_DATES = { startDate: spMidnight('2026-12-05'), endDate: spMidnight('2027-01-05') };

const expense = (amount: string) =>
  ({
    type: 'expense',
    amount,
  }) as never;

const key = (status: string) => `spending:${USER}:${PERIOD.id}:${status}`;

beforeEach(() => {
  jest.clearAllMocks();
  mockedPeriod.ensureCurrentPeriodExists.mockResolvedValue(PERIOD as never);
  mockedUser.findById.mockResolvedValue({ id: USER } as never);
  // Renda do período (entradas realizadas + recorrentes previstas), não mais o perfil.
  mockedIncome.mockResolvedValue({ period: { ...PERIOD, ...PERIOD_DATES }, income: 2000 });
  jest.mocked(cardUnposted).mockResolvedValue([]);
  mockedRepo.findByDedupeKey.mockResolvedValue(null);
  mockedRepo.create.mockResolvedValue({} as never);
  mockedRepo.deleteByDedupeKeys.mockResolvedValue(0);
});

describe('processUserSpendingAlert', () => {
  it('creates notification when spending reaches 75% (info / attention)', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1500')]);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.create).toHaveBeenCalledTimes(1);
    const arg = mockedRepo.create.mock.calls[0]![0];
    expect(arg.type).toBe('spending_alert');
    expect(arg.severity).toBe('info');
    expect(arg.dedupeKey).toBe(key('attention'));
    expect(arg.message).toContain('75%');
    expect(mockedRepo.deleteByDedupeKeys).toHaveBeenCalledWith([key('warning'), key('exceeded')]);
  });

  it('counts the unposted part of the card bill that closes in the period', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1000')]);
    jest
      .mocked(cardUnposted)
      .mockResolvedValue([
        { accountId: 'card', type: 'expense', amount: 800, category: { id: 'x', name: 'x' } },
      ]);

    await processUserSpendingAlert(USER);

    expect(cardUnposted).toHaveBeenCalledWith(USER, { ...PERIOD, ...PERIOD_DATES });
    expect(mockedRepo.create.mock.calls[0]![0].dedupeKey).toBe(key('warning'));
  });

  it('creates warning notification at 90%', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1800')]);

    await processUserSpendingAlert(USER);

    const arg = mockedRepo.create.mock.calls[0]![0];
    expect(arg.severity).toBe('warning');
    expect(arg.dedupeKey).toBe(key('warning'));
    expect(arg.message).toContain('90%');
    expect(mockedRepo.deleteByDedupeKeys).toHaveBeenCalledWith([key('exceeded')]);
  });

  it('creates danger notification when spending exceeds 100%', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('2100')]);

    await processUserSpendingAlert(USER);

    const arg = mockedRepo.create.mock.calls[0]![0];
    expect(arg.severity).toBe('danger');
    expect(arg.dedupeKey).toBe(key('exceeded'));
    expect(mockedRepo.deleteByDedupeKeys).not.toHaveBeenCalled();
  });

  it('safe status → remove all spending alerts and skip create', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1000')]);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.deleteByDedupeKeys).toHaveBeenCalledWith([
      key('attention'),
      key('warning'),
      key('exceeded'),
    ]);
    expect(mockedRepo.findByDedupeKey).not.toHaveBeenCalled();
    expect(mockedRepo.create).not.toHaveBeenCalled();
  });

  it('when spending drops from exceeded to attention → prune higher statuses', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1500')]);

    await processUserSpendingAlert(USER, PERIOD.id);

    expect(mockedIncome).toHaveBeenCalledWith(USER, PERIOD.id);
    expect(mockedRepo.deleteByDedupeKeys).toHaveBeenCalledWith([key('warning'), key('exceeded')]);
    expect(mockedRepo.create.mock.calls[0]![0].dedupeKey).toBe(key('attention'));
  });

  it('skips when the period has no income yet', async () => {
    mockedIncome.mockResolvedValue({ period: { ...PERIOD, ...PERIOD_DATES }, income: 0 });

    await processUserSpendingAlert(USER);

    expect(mockedTx.findByPeriodId).not.toHaveBeenCalled();
    expect(mockedRepo.create).not.toHaveBeenCalled();
    expect(mockedRepo.deleteByDedupeKeys).not.toHaveBeenCalled();
  });

  it('skips when user does not exist', async () => {
    mockedUser.findById.mockResolvedValue(null);

    await processUserSpendingAlert(USER);

    expect(mockedIncome).not.toHaveBeenCalled();
    expect(mockedRepo.create).not.toHaveBeenCalled();
  });

  it('idempotent: dedupeKey already exists → no create', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1800')]);
    mockedRepo.findByDedupeKey.mockResolvedValue({ id: 'n1' } as never);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.create).not.toHaveBeenCalled();
  });

  it('scheduler race: another run already stored the dedupe key → no error', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1800')]);
    mockedRepo.create.mockResolvedValue(null);

    await expect(processUserSpendingAlert(USER)).resolves.toBeUndefined();
  });

  it('unexpected create error propagates', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('1800')]);
    mockedRepo.create.mockRejectedValue(new Error('db down'));

    await expect(processUserSpendingAlert(USER)).rejects.toThrow('db down');
  });

  it('ignores income transactions when computing percentage', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([
      expense('1800'),
      { type: 'income', amount: 5000 } as never,
    ]);

    await processUserSpendingAlert(USER);

    const arg = mockedRepo.create.mock.calls[0]![0];
    expect(arg.dedupeKey).toBe(key('warning'));
  });
});

describe('spending alert status near a threshold', () => {
  beforeEach(() => {
    mockedIncome.mockResolvedValue({ period: { ...PERIOD, ...PERIOD_DATES }, income: 500000 });
  });

  it('does not flag exceeded for 99.995% spent', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('499975')]);

    await processUserSpendingAlert(USER);

    const arg = mockedRepo.create.mock.calls[0]![0];
    expect(arg.dedupeKey).toBe(key('warning'));
    expect(arg.severity).toBe('warning');
    expect(mockedRepo.deleteByDedupeKeys).toHaveBeenCalledWith([key('exceeded')]);
  });

  it('flags exceeded at exactly 100% spent', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('500000')]);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.create.mock.calls[0]![0].dedupeKey).toBe(key('exceeded'));
  });

  it('keeps attention at 89.995% spent', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('449975')]);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.create.mock.calls[0]![0].dedupeKey).toBe(key('attention'));
  });

  it('stays safe at 74.995% spent', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('374975')]);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.create).not.toHaveBeenCalled();
  });

  it('shows the percentage with two decimals in the message', async () => {
    mockedTx.findByPeriodId.mockResolvedValue([expense('416667')]);

    await processUserSpendingAlert(USER);

    expect(mockedRepo.create.mock.calls[0]![0].message).toContain(' 83.33% ');
  });
});
