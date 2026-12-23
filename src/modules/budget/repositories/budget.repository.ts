import { and, eq } from 'drizzle-orm';
import { db } from '@infra/db';
import { budgets, categories } from '@infra/db/schema';
import type { NewCategoryBudget, CategoryBudget } from '@infra/db/schema.types';
import type { IBudgetRepository } from './IBudgetRepository';

export const budgetRepository = {
  // null: a corrida perdeu para outro insert do mesmo (usuário, categoria).
  async create(data: NewCategoryBudget): Promise<CategoryBudget | null> {
    const [budget] = await db.insert(budgets).values(data).onConflictDoNothing().returning();
    if (!budget) return null;
    return budget;
  },

  async findByUserId(userId: string): Promise<CategoryBudget[]> {
    return db.select().from(budgets).where(eq(budgets.userId, userId));
  },

  async findByUserIdAndCategoryId(
    userId: string,
    categoryId: string
  ): Promise<CategoryBudget | null> {
    const [budget] = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, userId), eq(budgets.categoryId, categoryId)));
    if (budget == null) return null;
    return budget;
  },

  async findByIdAndUserId(id: string, userId: string): Promise<CategoryBudget | null> {
    const [budget] = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)));
    if (budget == null) return null;
    return budget;
  },

  async update(
    id: string,
    userId: string,
    data: Partial<NewCategoryBudget>
  ): Promise<CategoryBudget | null> {
    const [budget] = await db
      .update(budgets)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .returning();
    if (budget == null) return null;
    return budget;
  },

  async delete(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
      .returning();
    return result.length > 0;
  },

  async getBudgetWithCategory(userId: string) {
    return db
      .select({
        id: budgets.id,
        monthlyLimit: budgets.monthlyLimit,
        category: { id: categories.id, name: categories.name },
      })
      .from(budgets)
      .innerJoin(categories, eq(budgets.categoryId, categories.id))
      .where(eq(budgets.userId, userId));
  },
} satisfies IBudgetRepository;

export type { IBudgetRepository };
