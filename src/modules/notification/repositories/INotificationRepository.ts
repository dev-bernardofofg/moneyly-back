import type { Notification } from '@infra/db/schema.types';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type { NotificationInput } from '../notification.types';

export interface INotificationRepository {
  create(data: NotificationInput): Promise<Notification | null>;
  findByDedupeKey(dedupeKey: string): Promise<Notification | null>;
  findLatestByType(userId: string, type: string): Promise<Notification | null>;
  deleteByDedupeKeys(dedupeKeys: string[]): Promise<number>;
  findByUserPaginated(
    userId: string,
    pagination: PaginationQuery,
    unreadOnly?: boolean
  ): Promise<PaginationResult<Notification>>;
  markRead(id: string, userId: string): Promise<Notification | null>;
  markAllRead(userId: string): Promise<number>;
  deleteCreatedBefore(cutoff: Date): Promise<number>;
}
