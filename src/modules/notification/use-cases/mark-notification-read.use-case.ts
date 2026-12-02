import { NotFoundError } from '@core/errors';
import { notificationRepository } from '../repositories/notification.repository';

export const markNotificationReadUseCase = async (id: string, userId: string) => {
  const updated = await notificationRepository.markRead(id, userId);
  if (!updated) throw new NotFoundError('Notificação não encontrada');
  return updated;
};
