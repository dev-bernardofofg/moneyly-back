import { MAX_DEVICES_PER_USER } from '@modules/notification/notification.constants';
import { deviceRegistrationRepository } from '@modules/notification/repositories/device-registration.repository';
import { registerDeviceUseCase } from '@modules/notification/use-cases/register-device.use-case';

jest.mock('@modules/notification/repositories/device-registration.repository');

const repo = deviceRegistrationRepository as jest.Mocked<typeof deviceRegistrationRepository>;

const USER = '11111111-1111-1111-1111-111111111111';

const devices = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    fid: `fid-${index}`,
    lastSeenAt: new Date(2026, 0, index + 1),
  }));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('registerDeviceUseCase', () => {
  it('registers a new device under the cap without removing any', async () => {
    repo.findByUser.mockResolvedValue(devices(MAX_DEVICES_PER_USER - 1) as never);

    await registerDeviceUseCase(USER, 'new-fid');

    expect(repo.upsert).toHaveBeenCalledWith(USER, 'new-fid', undefined);
    expect(repo.deleteMany).not.toHaveBeenCalled();
  });

  it('removes the least recently seen devices to make room at the cap', async () => {
    repo.findByUser.mockResolvedValue(devices(MAX_DEVICES_PER_USER) as never);

    await registerDeviceUseCase(USER, 'new-fid');

    expect(repo.deleteMany).toHaveBeenCalledWith(['fid-0']);
    expect(repo.upsert).toHaveBeenCalledWith(USER, 'new-fid', undefined);
  });

  it('does not evict anything when the device is already registered', async () => {
    repo.findByUser.mockResolvedValue(devices(MAX_DEVICES_PER_USER) as never);

    await registerDeviceUseCase(USER, 'fid-3');

    expect(repo.deleteMany).not.toHaveBeenCalled();
    expect(repo.upsert).toHaveBeenCalledWith(USER, 'fid-3', undefined);
  });
});
