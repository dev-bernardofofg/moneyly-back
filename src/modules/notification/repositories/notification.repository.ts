import { and, count, desc, eq, inArray, lt } from 'drizzle-orm';
import { db } from '@infra/db';
import { notifications } from '@infra/db/schema';
import type { Notification } from '@infra/db/schema.types';
import type { NotificationInput } from '../notification.types';
import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type { INotificationRepository } from './INotificationRepository';

export const notificationRepository = {
  // null = dedupeKey já existia (outra execução do scheduler gravou antes).
  async create(data: NotificationInput): Promise<Notification | null> {
    const [notification] = await db
      .insert(notifications)
      .values(data)
      .onConflictDoNothing({ target: notifications.dedupeKey })
      .returning();
    if (notification == null) return null;
    return notification;
  },

  async findByDedupeKey(dedupeKey: string): Promise<Notification | null> {
    const [notification] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, dedupeKey))
      .limit(1);
    if (notification == null) return null;
    return notification;
  },

  async findLatestByType(userId: string, type: string): Promise<Notification | null> {
    const [notification] = await db
      .select()
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), eq(notifications.type, type as Notification['type']))
      )
      .orderBy(desc(notifications.createdAt))
      .limit(1);
    if (notification == null) return null;
    return notification;
  },

  async deleteByDedupeKeys(dedupeKeys: string[]): Promise<number> {
    if (dedupeKeys.length === 0) return 0;
    const deleted = await db
      .delete(notifications)
      .where(inArray(notifications.dedupeKey, dedupeKeys))
      .returning({ id: notifications.id });
    return deleted.length;
  },

  async findByUserPaginated(
    userId: string,
    pagination: PaginationQuery,
    unreadOnly = false
  ): Promise<PaginationResult<Notification>> {
    const conditions = [eq(notifications.userId, userId)];
    if (unreadOnly) conditions.push(eq(notifications.isRead, false));

    const totalResult = await db
      .select({ value: count() })
      .from(notifications)
      .where(and(...conditions));
    let total = 0;
    const totalRow = totalResult[0];
    if (totalRow) total = totalRow.value;

    const data = await db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt))
      .limit(pagination.limit)
      .offset(pagination.offset);

    const page = Math.floor(pagination.offset / pagination.limit) + 1;
    return PaginationHelper.createPaginationResult(data, total, page, pagination.limit);
  },

  async markRead(id: string, userId: string): Promise<Notification | null> {
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .returning();
    if (updated == null) return null;
    return updated;
  },

  async markAllRead(userId: string): Promise<number> {
    const result = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)))
      .returning();
    return result.length;
  },

  async deleteCreatedBefore(cutoff: Date): Promise<number> {
    const result = await db
      .delete(notifications)
      .where(lt(notifications.createdAt, cutoff))
      .returning({ id: notifications.id });
    return result.length;
  },
} satisfies INotificationRepository;

export type { INotificationRepository };
