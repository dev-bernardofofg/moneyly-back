import type { Category, NewCategory } from '@infra/db/schema.types';
import type { GlobalCategoryVisibilityResult, ICategoryUsage } from '../category.types';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';

export interface ICategoryRepository {
  create(data: NewCategory): Promise<Category | undefined>;
  findByUserId(userId: string): Promise<Category[]>;
  findByUserIdPaginated(
    userId: string,
    pagination: PaginationQuery
  ): Promise<PaginationResult<Category>>;
  findByNameVisibleToUser(name: string, userId: string): Promise<Category[]>;
  findByIdAndUserId(id: string, userId: string): Promise<Category | null>;
  update(id: string, userId: string, data: NewCategory): Promise<Category | undefined>;
  delete(id: string, userId: string): Promise<Category[]>;
  countUsage(id: string): Promise<ICategoryUsage>;
  findGlobalCategories(): Promise<Category[]>;
  findGlobalById(id: string): Promise<Category | null>;
  findHiddenByUserId(userId: string): Promise<Category[]>;
  createGlobalCategory(name: string): Promise<Category | undefined>;
  hideGlobalCategoryForUser(userId: string, categoryId: string): Promise<unknown>;
  showGlobalCategoryForUser(
    userId: string,
    categoryId: string
  ): Promise<GlobalCategoryVisibilityResult>;
}
