import { and, eq, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import { userCategoryPreferences } from '@infra/db/schema';
import type { NewUserCategoryPreference, UserCategoryPreference } from '@infra/db/schema.types';
import type { IUserCategoryPreferencesRepository } from './IUserCategoryPreferencesRepository';

export const userCategoryPreferencesRepository = {
  async create(data: NewUserCategoryPreference): Promise<UserCategoryPreference | undefined> {
    // Esconder duas vezes (duplo clique) cai no índice único: a segunda escrita só repete o estado.
    const [preference] = await db
      .insert(userCategoryPreferences)
      .values(data)
      .onConflictDoUpdate({
        target: [userCategoryPreferences.userId, userCategoryPreferences.categoryId],
        set: { isVisible: data.isVisible, updatedAt: sql`now()` },
      })
      .returning();
    return preference;
  },

  async findByUserIdAndCategoryId(
    userId: string,
    categoryId: string
  ): Promise<UserCategoryPreference | null> {
    const [preference] = await db
      .select()
      .from(userCategoryPreferences)
      .where(
        and(
          eq(userCategoryPreferences.userId, userId),
          eq(userCategoryPreferences.categoryId, categoryId)
        )
      );
    if (preference == null) return null;
    return preference;
  },

  async updateVisibility(
    userId: string,
    categoryId: string,
    isVisible: boolean
  ): Promise<UserCategoryPreference | undefined> {
    const [preference] = await db
      .update(userCategoryPreferences)
      .set({ isVisible, updatedAt: new Date() })
      .where(
        and(
          eq(userCategoryPreferences.userId, userId),
          eq(userCategoryPreferences.categoryId, categoryId)
        )
      )
      .returning();
    return preference;
  },

  async delete(userId: string, categoryId: string): Promise<void> {
    await db
      .delete(userCategoryPreferences)
      .where(
        and(
          eq(userCategoryPreferences.userId, userId),
          eq(userCategoryPreferences.categoryId, categoryId)
        )
      );
  },

  async createDefaultPreferencesForUser(
    userId: string,
    globalCategoryIds: string[]
  ): Promise<UserCategoryPreference[]> {
    const preferencesToInsert = globalCategoryIds.map((categoryId) => ({
      userId,
      categoryId,
      isVisible: true,
    }));
    return db
      .insert(userCategoryPreferences)
      .values(preferencesToInsert)
      .onConflictDoNothing()
      .returning();
  },
} satisfies IUserCategoryPreferencesRepository;

export type { IUserCategoryPreferencesRepository };
