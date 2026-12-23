import { PUSH_BODY, PUSH_TITLE } from '../notification.constants';
import type { Notification } from '@infra/db/schema.types';
import type { NotificationInput } from '../notification.types';
import { notificationRepository } from '../repositories/notification.repository';
import { sendPushToUser } from '../services/push.service';
import { resolvePushVisual } from '../helpers/push-visual';

/**
 * Cria a notificação in-app (idempotente via dedupeKey) e dispara o push.
 * Retorna null quando a notificação já existia — nesse caso nada é enviado,
 * o que mantém o push tão idempotente quanto o registro no banco.
 */
export const dispatchNotification = async (
  data: NotificationInput
): Promise<Notification | null> => {
  const existing = await notificationRepository.findByDedupeKey(data.dedupeKey);
  if (existing) return null;

  // Corrida do scheduler: a outra execução gravou entre a checagem e o insert.
  const created = await notificationRepository.create(data);
  if (!created) return null;

  const visual = resolvePushVisual(created.type, created.relatedId);

  let relatedId: string | undefined;
  if (created.relatedId != null) relatedId = created.relatedId;

  await sendPushToUser(created.userId, {
    title: PUSH_TITLE,
    body: PUSH_BODY,
    url: visual.url,
    icon: visual.icon,
    image: visual.image,
    badge: visual.badge,
    notificationId: created.id,
    type: created.type,
    relatedId,
  });

  return created;
};
