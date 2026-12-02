import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationParams } from '@core/helpers/pagination.types';
import { requireUser } from '@modules/user';
import { notificationRepository } from '../repositories/notification.repository';

export const listNotificationsUseCase = async (
  userId: string,
  pagination: PaginationParams,
  unreadOnly = false
) => {
  await requireUser(userId);
  const query = PaginationHelper.validateAndParse(pagination);
  return notificationRepository.findByUserPaginated(userId, query, unreadOnly);
};
