/**
 * Envio de push via FCM. Stateless, compartilhado pelos use-cases que criam
 * notificações. Nunca lança: push é efeito colateral — falhar aqui não pode
 * derrubar a criação da notificação in-app.
 */
import { getMessaging } from '@infra/firebase';
import { logger } from '@core/lib/logger';
import {
  DEAD_DEVICE_CODES,
  FCM_MAX_BATCH_SIZE,
  FID_LOG_PREFIX_LENGTH,
} from '../notification.constants';
import { chunk } from '../helpers/chunk';
import { toFcmData } from '../helpers/to-fcm-data';
import type { ErrorWithCause, PushPayload } from '../notification.types';
import { deviceRegistrationRepository } from '../repositories/device-registration.repository';

/**
 * Envia push para todos os devices do usuário.
 *
 * Payload é data-only de propósito: o service worker monta a notificação em
 * `onBackgroundMessage`. Com o bloco `notification` do FCM o browser exibiria
 * sozinho e o SW exibiria de novo — duas notificações para o mesmo evento.
 */
export const sendPushToUser = async (userId: string, payload: PushPayload): Promise<void> => {
  const messaging = getMessaging();
  if (!messaging) {
    logger.warn('[push] skip — Firebase Admin não configurado (FIREBASE_*)');
    return;
  }

  try {
    const devices = await deviceRegistrationRepository.findByUser(userId);
    if (devices.length === 0) {
      logger.warn('[push] skip — nenhum device registrado para o usuário', { userId });
      return;
    }

    const data = toFcmData(payload);

    const deadFids: string[] = [];
    let successCount = 0;
    let failureCount = 0;

    logger.info('[push] enviando', { userId, devices: devices.length, type: payload.type });

    for (const batch of chunk(
      devices.map((device) => device.fid),
      FCM_MAX_BATCH_SIZE
    )) {
      const response = await messaging.sendEachForMulticast({
        fids: batch,
        data,
        webpush: { headers: { Urgency: 'normal' } },
      });

      successCount += response.successCount;
      failureCount += response.failureCount;

      response.responses.forEach((result, index) => {
        if (!result.error) return;

        const fid = batch[index] as string;
        logger.warn('[push] falha por device', {
          userId,
          fidPrefix: fid.slice(0, FID_LOG_PREFIX_LENGTH),
          code: result.error.code,
          message: result.error.message,
        });

        if (DEAD_DEVICE_CODES.has(result.error.code)) {
          deadFids.push(fid);
        }
      });
    }

    if (deadFids.length > 0) {
      await deviceRegistrationRepository.deleteMany(deadFids);
      logger.info('[push] devices inválidos removidos', { count: deadFids.length });
    }

    if (failureCount > 0) {
      logger.warn('[push] envio parcial', { userId, success: successCount, failure: failureCount });
    } else if (successCount > 0) {
      logger.info('[push] enviado', { userId, success: successCount });
    }
  } catch (error) {
    const err = error as ErrorWithCause;
    logger.error('[push] falha ao enviar notificação', err, {
      userId,
      cause: err.cause instanceof Error ? err.cause.message : err.cause,
    });
  }
};
