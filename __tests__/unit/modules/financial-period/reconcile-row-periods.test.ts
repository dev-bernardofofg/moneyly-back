import { reconcileRowPeriods } from '@modules/financial-period/use-cases/reconcile-row-periods.use-case';
import { settleRows } from '@modules/financial-period/use-cases/settle-rows.use-case';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';

jest.mock('@modules/financial-period/repositories/financial-period.repository');
jest.mock('@modules/financial-period/use-cases/settle-rows.use-case');

const mockedRepo = financialPeriodRepository as jest.Mocked<typeof financialPeriodRepository>;
const mockedSettle = settleRows as jest.MockedFunction<typeof settleRows>;
const NOW = new Date('2026-12-23T12:00:00.000Z');

beforeEach(() => {
  jest.resetAllMocks();
  mockedRepo.findRowsWrittenSince.mockResolvedValue([
    { id: 't1', userId: 'u1' },
    { id: 't2', userId: 'u2' },
    { id: 't3', userId: 'u1' },
  ]);
});

describe('reconcileRowPeriods', () => {
  it('settles the rows written in the last 48 hours, one user at a time', async () => {
    mockedSettle.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(reconcileRowPeriods(NOW)).resolves.toBe(1);

    expect(mockedRepo.findRowsWrittenSince).toHaveBeenCalledWith(
      new Date('2026-12-21T12:00:00.000Z')
    );
    expect(mockedSettle.mock.calls).toEqual([
      ['u1', ['t1', 't3']],
      ['u2', ['t2']],
    ]);
  });

  it('goes on to the next user and fails at the end when one cannot be settled', async () => {
    mockedSettle.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(1);

    await expect(reconcileRowPeriods(NOW)).rejects.toThrow('1 usuário');

    expect(mockedSettle).toHaveBeenCalledTimes(2);
  });
});
