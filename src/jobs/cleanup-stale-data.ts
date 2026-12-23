import { subDays } from 'date-fns';
import { logger } from '@core/lib/logger';
import { refreshTokenRepository } from '@modules/auth/repositories/refresh-token.repository';
import { deviceRegistrationRepository } from '@modules/notification/repositories/device-registration.repository';
import { notificationRepository } from '@modules/notification/repositories/notification.repository';
import { DEVICE_STALE_DAYS, NOTIFICATION_RETENTION_DAYS } from './cleanup-stale-data.constants';
import type { ICleanupResult } from './cleanup-stale-data.types';

export const cleanupStaleData = async (): Promise<ICleanupResult> => {
  const now = Date.now();
  const refreshTokens = await refreshTokenRepository.deleteExpired();
  const notifications = await notificationRepository.deleteCreatedBefore(
    subDays(now, NOTIFICATION_RETENTION_DAYS)
  );
  const devices = await deviceRegistrationRepository.deleteNotSeenSince(
    subDays(now, DEVICE_STALE_DAYS)
  );

  // Depois do refresh token vencido sair: aparelho de sessão expirada não recebe mais push.
  const devicesWithoutSession = await deviceRegistrationRepository.deleteWithoutActiveSession(
    new Date(now)
  );

  const result: ICleanupResult = { refreshTokens, notifications, devices, devicesWithoutSession };
  logger.info('[cleanup] dados vencidos removidos', { ...result });
  return result;
};
