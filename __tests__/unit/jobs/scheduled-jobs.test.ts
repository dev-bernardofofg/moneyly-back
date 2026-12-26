import { runScheduledJobs } from '../../../src/jobs/scheduled-jobs';
import { SCHEDULED_JOBS } from '../../../src/jobs/scheduled-jobs.constants';
import {
  processBillReminders,
  processCardBillReminders,
  processCheckInReminders,
  processSpendingAlerts,
} from '@modules/notification';
import { reconcileRowPeriods } from '@modules/financial-period';
import { syncCdiRates } from '@modules/market-rate';
import { saveFreeBalanceSnapshots } from '@modules/overview';
import { processRecurringTransactions } from '@modules/recurring-transaction';
import { cleanupStaleData } from '../../../src/jobs/cleanup-stale-data';

jest.mock('@modules/financial-period', () => ({
  reconcileRowPeriods: jest.fn(),
}));
jest.mock('@modules/market-rate', () => ({
  syncCdiRates: jest.fn(),
}));
jest.mock('@modules/notification', () => ({
  processBillReminders: jest.fn(),
  processCardBillReminders: jest.fn(),
  processCheckInReminders: jest.fn(),
  processSpendingAlerts: jest.fn(),
}));
jest.mock('@modules/overview', () => ({
  saveFreeBalanceSnapshots: jest.fn(),
}));
jest.mock('../../../src/jobs/cleanup-stale-data', () => ({
  cleanupStaleData: jest.fn(),
}));
jest.mock('@modules/recurring-transaction', () => ({
  processRecurringTransactions: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

describe('runScheduledJobs', () => {
  it('runs recurrences and reminders', async () => {
    await expect(runScheduledJobs()).resolves.toEqual({ failed: [] });

    expect(processRecurringTransactions).toHaveBeenCalledTimes(1);
    expect(reconcileRowPeriods).toHaveBeenCalledTimes(1);
    expect(saveFreeBalanceSnapshots).toHaveBeenCalledTimes(1);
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

  // Um timeout no registro diário não pode derrubar os lembretes.
  it('saves the free balance after every other job', () => {
    const names: string[] = SCHEDULED_JOBS.map(({ name }) => name);

    expect(names.at(-1)).toBe('free balance snapshots');
    expect(names.indexOf('recurring transactions')).toBeLessThan(names.length - 1);
    expect(names.indexOf('row period reconciliation')).toBeLessThan(names.length - 1);
  });

  it('does not run spending alerts', async () => {
    await runScheduledJobs();

    expect(processSpendingAlerts).not.toHaveBeenCalled();
  });
});
