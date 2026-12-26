import { freeBalanceSnapshotRepository } from '@modules/overview/repositories/free-balance-snapshot.repository';
import { getFreeBalanceUseCase } from '@modules/overview/use-cases/get-free-balance.use-case';
import { saveFreeBalanceSnapshots } from '@modules/overview/use-cases/save-free-balance-snapshots.use-case';
import { userRepository } from '@modules/user/repositories/user.repository';

jest.mock('@core/lib/logger');
jest.mock('@modules/user/repositories/user.repository');
jest.mock('@modules/overview/use-cases/get-free-balance.use-case');
jest.mock('@modules/overview/repositories/free-balance-snapshot.repository');

const users = userRepository as jest.Mocked<typeof userRepository>;
const balance = getFreeBalanceUseCase as jest.Mock;
const snapshots = freeBalanceSnapshotRepository as jest.Mocked<
  typeof freeBalanceSnapshotRepository
>;

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers().setSystemTime(new Date('2026-12-25T09:00:00.000Z'));
  users.findAll.mockResolvedValue([
    { id: 'u1', firstAccess: false },
    { id: 'u2', firstAccess: true },
    { id: 'u3', firstAccess: false },
  ] as never);
  balance.mockResolvedValue({ total: 124000, confidence: 'high' });
});

afterEach(() => jest.useRealTimers());

it('stores the balance of today for users past the first access', async () => {
  await expect(saveFreeBalanceSnapshots()).resolves.toBe(2);

  expect(snapshots.upsert).toHaveBeenCalledWith({
    userId: 'u1',
    day: new Date('2026-12-25T03:00:00.000Z'),
    total: 124000,
    confidence: 'high',
  });
  expect(balance).not.toHaveBeenCalledWith('u2');
});

it('goes on when one user fails and reports it at the end', async () => {
  balance.mockRejectedValueOnce(new Error('timeout'));

  await expect(saveFreeBalanceSnapshots()).rejects.toThrow('1 usuário');
  expect(snapshots.upsert).toHaveBeenCalledTimes(1);
});
