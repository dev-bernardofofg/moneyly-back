import { runScheduledJobs } from '../../../src/jobs/scheduled-jobs';
import {
  processBillReminders,
  processCardBillReminders,
  processCheckInReminders,
  processSpendingAlerts,
} from '@modules/notification';
import { syncCdiRates } from '@modules/market-rate';
import { processRecurringTransactions } from '@modules/recurring-transaction';
import { purgeExpiredRefreshTokensUseCase } from '@modules/auth/use-cases/purge-expired-refresh-tokens.use-case';

jest.mock('@modules/market-rate', () => ({
  syncCdiRates: jest.fn(),
}));
jest.mock('@modules/notification', () => ({
  processBillReminders: jest.fn(),
  processCardBillReminders: jest.fn(),
  processCheckInReminders: jest.fn(),
  processSpendingAlerts: jest.fn(),
}));
jest.mock('../../../src/jobs/cleanup-stale-data', () => ({
  cleanupStaleData: jest.fn(),
}));
jest.mock('@modules/recurring-transaction', () => ({
  processRecurringTransactions: jest.fn(),
}));

jest.mock('@modules/auth/use-cases/purge-expired-refresh-tokens.use-case', () => ({
  purgeExpiredRefreshTokensUseCase: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe('runScheduledJobs', () => {
  it('runs recurrences and reminders', async () => {
    await expect(runScheduledJobs()).resolves.toEqual({ failed: [] });

    expect(processRecurringTransactions).toHaveBeenCalledTimes(1);
    expect(processBillReminders).toHaveBeenCalledTimes(1);
    expect(processCardBillReminders).toHaveBeenCalledTimes(1);
    expect(processCheckInReminders).toHaveBeenCalledTimes(1);
    expect(syncCdiRates).toHaveBeenCalledTimes(1);
    expect(cleanupStaleData).toHaveBeenCalledTimes(1);
  });

  it('keeps running the other jobs when the cleanup fails', async () => {
    (cleanupStaleData as jest.Mock).mockRejectedValueOnce(new Error('falha'));

    await expect(runScheduledJobs()).resolves.toEqual({ failed: ['cleanup stale data'] });
  });

  it('purges the expired refresh tokens', async () => {
    await runScheduledJobs();

    expect(purgeExpiredRefreshTokensUseCase).toHaveBeenCalledTimes(1);
  });

  it('does not run spending alerts', async () => {
    await runScheduledJobs();

    expect(processSpendingAlerts).not.toHaveBeenCalled();
  });
});
