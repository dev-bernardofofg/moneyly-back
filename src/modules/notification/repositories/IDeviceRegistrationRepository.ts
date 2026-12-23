import type { DeviceRegistration } from '@infra/db/schema.types';

export interface IDeviceRegistrationRepository {
  upsert(userId: string, fid: string, userAgent?: string): Promise<DeviceRegistration>;
  findByUser(userId: string): Promise<DeviceRegistration[]>;
  deleteByFid(userId: string, fid: string): Promise<void>;
  deleteMany(fids: string[]): Promise<void>;
  deleteNotSeenSince(cutoff: Date): Promise<number>;
  deleteWithoutActiveSession(now: Date): Promise<number>;
}
