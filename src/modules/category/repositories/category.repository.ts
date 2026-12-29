import { and, asc, count, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '@infra/db';
import {
  budgets,
  categories as categoriesTable,
  recurringTransactions,
  transactions,
  userCategoryPreferences,
} from '@infra/db/schema';
import type { Category, NewCategory } from '@infra/db/schema.types';
import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type { GlobalCategoryVisibilityResult, ICategoryUsage } from '../category.types';
import type { ICategoryRepository } from './ICategoryRepository';
import { userCategoryPreferencesRepository } from './user-category-preferences.repository';

export const categoryRepository = {
  async create(data: NewCategory): Promise<Category | undefined> {
    const [category] = await db.insert(categoriesTable).values(data).returning();
    return category;
  },

  async findByUserId(userId: string): Promise<Category[]> {
    const personal = await db
      .select()
      .from(categoriesTable)
      .where(eq(categoriesTable.userId, userId))
      .orderBy(asc(categoriesTable.name), asc(categoriesTable.id));

    const global = await db
      .select({
        id: categoriesTable.id,
        name: categoriesTable.name,
        isGlobal: categoriesTable.isGlobal,
        createdAt: categoriesTable.createdAt,
        updatedAt: categoriesTable.updatedAt,
        userId: categoriesTable.userId,
      })
      .from(categoriesTable)
      .leftJoin(
        userCategoryPreferences,
        and(
          eq(categoriesTable.id, userCategoryPreferences.categoryId),
          eq(userCategoryPreferences.userId, userId)
        )
      )
      .where(
        and(
          eq(categoriesTable.isGlobal, true),
          or(
            isNull(userCategoryPreferences.categoryId),
            eq(userCategoryPreferences.isVisible, true)
          )
        )
      )
      .orderBy(asc(categoriesTable.name), asc(categoriesTable.id));

    return [...personal, ...global];
  },

  async findByUserIdPaginated(
    userId: string,
    pagination: PaginationQuery
  ): Promise<PaginationResult<Category>> {
    const personalCountResult = await db
      .select({ value: count() })
      .from(categoriesTable)
      .where(eq(categoriesTable.userId, userId));
    let personalCount = 0;
    const personalRow = personalCountResult[0];
    if (personalRow) personalCount = personalRow.value;

    const globalCountResult = await db
      .select({ value: count() })
      .from(categoriesTable)
      .leftJoin(
        userCategoryPreferences,
        and(
          eq(categoriesTable.id, userCategoryPreferences.categoryId),
          eq(userCategoryPreferences.userId, userId)
        )
      )
      .where(
        and(
          eq(categoriesTable.isGlobal, true),
          or(
            isNull(userCategoryPreferences.categoryId),
            eq(userCategoryPreferences.isVisible, true)
          )
        )
      );
    let globalCount = 0;
    const globalRow = globalCountResult[0];
    if (globalRow) globalCount = globalRow.value;

    const total = personalCount + globalCount;

    const personalCategories = await db
      .select()
      .from(categoriesTable)
      .where(eq(categoriesTable.userId, userId))
      .orderBy(asc(categoriesTable.name), asc(categoriesTable.id))
      .limit(pagination.limit)
      .offset(pagination.offset);

    const remainingLimit = pagination.limit - personalCategories.length;
    const remainingOffset = Math.max(0, pagination.offset - personalCount);

    let globalCategories: Category[] = [];
    if (remainingLimit > 0) {
      globalCategories = await db
        .select({
          id: categoriesTable.id,
          name: categoriesTable.name,
          isGlobal: categoriesTable.isGlobal,
          createdAt: categoriesTable.createdAt,
          updatedAt: categoriesTable.updatedAt,
          userId: categoriesTable.userId,
        })
        .from(categoriesTable)
        .leftJoin(
          userCategoryPreferences,
          and(
            eq(categoriesTable.id, userCategoryPreferences.categoryId),
            eq(userCategoryPreferences.userId, userId)
          )
        )
        .where(
          and(
            eq(categoriesTable.isGlobal, true),
            or(
              isNull(userCategoryPreferences.categoryId),
              eq(userCategoryPreferences.isVisible, true)
            )
          )
        )
        .orderBy(asc(categoriesTable.name), asc(categoriesTable.id))
        .limit(remainingLimit)
        .offset(remainingOffset);
    }

    const page = Math.floor(pagination.offset / pagination.limit) + 1;
    return PaginationHelper.createPaginationResult(
      [...personalCategories, ...globalCategories],
      total,
      page,
      pagination.limit
    );
  },

  async findByNameVisibleToUser(name: string, userId: string): Promise<Category[]> {
    return db
      .select()
      .from(categoriesTable)
      .where(
        and(
          sql`lower(${categoriesTable.name}) = lower(${name})`,
          or(eq(categoriesTable.userId, userId), eq(categoriesTable.isGlobal, true))
        )
      );
  },

  async findByIdAndUserId(id: string, userId: string): Promise<Category | null> {
    const [personal] = await db
      .select()
      .from(categoriesTable)
      .where(and(eq(categoriesTable.id, id), eq(categoriesTable.userId, userId)));
    if (personal) return personal;

    const [global] = await db
      .select({
        id: categoriesTable.id,
        name: categoriesTable.name,
        isGlobal: categoriesTable.isGlobal,
        createdAt: categoriesTable.createdAt,
        updatedAt: categoriesTable.updatedAt,
        userId: categoriesTable.userId,
      })
      .from(categoriesTable)
      .leftJoin(
        userCategoryPreferences,
        and(
          eq(categoriesTable.id, userCategoryPreferences.categoryId),
          eq(userCategoryPreferences.userId, userId)
        )
      )
      .where(
        and(
          eq(categoriesTable.id, id),
          eq(categoriesTable.isGlobal, true),
          or(
            isNull(userCategoryPreferences.categoryId),
            eq(userCategoryPreferences.isVisible, true)
          )
        )
      );
    if (global == null) return null;
    return global;
  },

  async update(id: string, userId: string, data: NewCategory): Promise<Category | undefined> {
    const [category] = await db
      .update(categoriesTable)
      .set(data)
      .where(and(eq(categoriesTable.id, id), eq(categoriesTable.userId, userId)))
      .returning();
    return category;
  },

  async delete(id: string, userId: string): Promise<Category[]> {
    return db
      .delete(categoriesTable)
      .where(and(eq(categoriesTable.id, id), eq(categoriesTable.userId, userId)))
      .returning();
  },

  async countUsage(id: string): Promise<ICategoryUsage> {
    const [transactionRows, recurringRows, budgetRows] = await Promise.all([
      db.select({ value: count() }).from(transactions).where(eq(transactions.categoryId, id)),
      db
        .select({ value: count() })
        .from(recurringTransactions)
        .where(eq(recurringTransactions.categoryId, id)),
      db.select({ value: count() }).from(budgets).where(eq(budgets.categoryId, id)),
    ]);
    const usage: ICategoryUsage = { transactions: 0, recurringTransactions: 0, budgets: 0 };
    const [transactionRow] = transactionRows;
    if (transactionRow) usage.transactions = transactionRow.value;
    const [recurringRow] = recurringRows;
    if (recurringRow) usage.recurringTransactions = recurringRow.value;
    const [budgetRow] = budgetRows;
    if (budgetRow) usage.budgets = budgetRow.value;
    return usage;
  },

  async findGlobalCategories(): Promise<Category[]> {
    return db.select().from(categoriesTable).where(eq(categoriesTable.isGlobal, true));
  },

  async findGlobalById(id: string): Promise<Category | null> {
    const [category] = await db
      .select()
      .from(categoriesTable)
      .where(and(eq(categoriesTable.id, id), eq(categoriesTable.isGlobal, true)));
    if (category == null) return null;
    return category;
  },

  async findHiddenByUserId(userId: string): Promise<Category[]> {
    return db
      .select({
        id: categoriesTable.id,
        name: categoriesTable.name,
        isGlobal: categoriesTable.isGlobal,
        createdAt: categoriesTable.createdAt,
        updatedAt: categoriesTable.updatedAt,
        userId: categoriesTable.userId,
      })
      .from(categoriesTable)
      .innerJoin(
        userCategoryPreferences,
        and(
          eq(categoriesTable.id, userCategoryPreferences.categoryId),
          eq(userCategoryPreferences.userId, userId)
        )
      )
      .where(and(eq(categoriesTable.isGlobal, true), eq(userCategoryPreferences.isVisible, false)))
      .orderBy(asc(categoriesTable.name), asc(categoriesTable.id));
  },

  async createGlobalCategory(name: string): Promise<Category | undefined> {
    const [category] = await db
      .insert(categoriesTable)
      .values({ name, isGlobal: true, userId: null })
      .returning();
    return category;
  },

  async hideGlobalCategoryForUser(userId: string, categoryId: string): Promise<unknown> {
    const [category] = await db
      .select()
      .from(categoriesTable)
      .where(and(eq(categoriesTable.id, categoryId), eq(categoriesTable.isGlobal, true)));
    if (!category) throw new Error('Categoria não encontrada ou não é global');

    const existing = await userCategoryPreferencesRepository.findByUserIdAndCategoryId(
      userId,
      categoryId
    );
    if (existing) {
      return userCategoryPreferencesRepository.updateVisibility(userId, categoryId, false);
    }
    return userCategoryPreferencesRepository.create({ userId, categoryId, isVisible: false });
  },

  async showGlobalCategoryForUser(
    userId: string,
    categoryId: string
  ): Promise<GlobalCategoryVisibilityResult> {
    const [category] = await db
      .select()
      .from(categoriesTable)
      .where(and(eq(categoriesTable.id, categoryId), eq(categoriesTable.isGlobal, true)));
    if (!category) throw new Error('Categoria não encontrada ou não é global');

    const existing = await userCategoryPreferencesRepository.findByUserIdAndCategoryId(
      userId,
      categoryId
    );
    if (existing) {
      await userCategoryPreferencesRepository.delete(userId, categoryId);
      return { message: 'Preferência removida, categoria agora visível' };
    }
    return { message: 'Categoria já estava visível' };
  },
} satisfies ICategoryRepository;

export type { ICategoryRepository };
