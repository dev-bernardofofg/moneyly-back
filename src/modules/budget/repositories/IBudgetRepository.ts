import type { CategoryBudget, NewCategoryBudget } from '@infra/db/schema.types';

export type BudgetWithCategory = {
  id: string;
  monthlyLimit: number | null;
  category: { id: string; name: string };
};

export interface IBudgetRepository {
  create(data: NewCategoryBudget): Promise<CategoryBudget | null>;
  findByUserId(userId: string): Promise<CategoryBudget[]>;
  findByUserIdAndCategoryId(userId: string, categoryId: string): Promise<CategoryBudget | null>;
  findByIdAndUserId(id: string, userId: string): Promise<CategoryBudget | null>;
  update(
    id: string,
    userId: string,
    data: Partial<NewCategoryBudget>
  ): Promise<CategoryBudget | null>;
  delete(id: string, userId: string): Promise<boolean>;
  getBudgetWithCategory(userId: string): Promise<BudgetWithCategory[]>;
}
