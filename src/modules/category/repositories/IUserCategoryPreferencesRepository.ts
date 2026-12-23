import type { NewUserCategoryPreference, UserCategoryPreference } from '@infra/db/schema.types';

export interface IUserCategoryPreferencesRepository {
  create(data: NewUserCategoryPreference): Promise<UserCategoryPreference | undefined>;
  findByUserIdAndCategoryId(
    userId: string,
    categoryId: string
  ): Promise<UserCategoryPreference | null>;
  updateVisibility(
    userId: string,
    categoryId: string,
    isVisible: boolean
  ): Promise<UserCategoryPreference | undefined>;
  delete(userId: string, categoryId: string): Promise<void>;
  createDefaultPreferencesForUser(
    userId: string,
    globalCategoryIds: string[]
  ): Promise<UserCategoryPreference[]>;
}
