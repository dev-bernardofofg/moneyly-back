import { MAX_DEVICES_PER_USER } from '../notification.constants';
import type { RegisterDeviceResult } from '../notification.types';
import { deviceRegistrationRepository } from '../repositories/device-registration.repository';

/**
 * Registra (ou renova) o FID do dispositivo para o usuário logado.
 * O front chama isso sempre que o SDK emite um FID — inclusive em rotações.
 */
export const registerDeviceUseCase = async (
  userId: string,
  fid: string,
  userAgent?: string
): Promise<RegisterDeviceResult> => {
  const current = await deviceRegistrationRepository.findByUser(userId);
  const isKnown = current.some((device) => device.fid === fid);
  if (!isKnown && current.length >= MAX_DEVICES_PER_USER) {
    const surplus = current.length - MAX_DEVICES_PER_USER + 1;
    const oldest = current
      .slice()
      .sort((a, b) => a.lastSeenAt.getTime() - b.lastSeenAt.getTime())
      .slice(0, surplus)
      .map((device) => device.fid);
    await deviceRegistrationRepository.deleteMany(oldest);
  }

  await deviceRegistrationRepository.upsert(userId, fid, userAgent);
  return { registered: true };
};
