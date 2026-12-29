import { and, count, eq, getTableColumns, gt, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { db } from '@infra/db';
import { accounts, recurringTransactions } from '@infra/db/schema';
import type { NewRecurringTransaction, RecurringTransaction } from '@infra/db/schema.types';
import { PaginationHelper } from '@core/helpers/pagination';
import type { PaginationQuery, PaginationResult } from '@core/helpers/pagination.types';
import type { DbExecutor } from '@modules/financial-period';
import type { IRecurringTransactionRepository } from './IRecurringTransactionRepository';

export const recurringTransactionRepository = {
  async create(
    data: Omit<NewRecurringTransaction, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<RecurringTransaction> {
    const [recurring] = await db.insert(recurringTransactions).values(data).returning();
    if (!recurring) throw new Error('Falha ao criar transação recorrente');
    return recurring;
  },

  // null: outro envio com a mesma chave de idempotência gravou primeiro. Sem chave nunca conflita.
  async createOnce(
    data: Omit<NewRecurringTransaction, 'id' | 'createdAt' | 'updatedAt'>,
    executor: DbExecutor = db
  ): Promise<RecurringTransaction | null> {
    const [recurring] = await executor
      .insert(recurringTransactions)
      .values(data)
      .onConflictDoNothing({
        target: [recurringTransactions.userId, recurringTransactions.idempotencyKey],
      })
      .returning();
    if (!recurring) return null;
    return recurring;
  },

  async findByIdempotencyKey(userId: string, key: string): Promise<RecurringTransaction | null> {
    const [recurring] = await db
      .select()
      .from(recurringTransactions)
      .where(
        and(eq(recurringTransactions.userId, userId), eq(recurringTransactions.idempotencyKey, key))
      );
    if (!recurring) return null;
    return recurring;
  },

  async findByIdempotencyKeys(userId: string, keys: string[]): Promise<RecurringTransaction[]> {
    return db
      .select()
      .from(recurringTransactions)
      .where(
        and(
          eq(recurringTransactions.userId, userId),
          inArray(recurringTransactions.idempotencyKey, keys)
        )
      );
  },

  async findByUserId(userId: string, includeInactive = false): Promise<RecurringTransaction[]> {
    const conditions = [eq(recurringTransactions.userId, userId)];
    if (!includeInactive) conditions.push(eq(recurringTransactions.isActive, true));
    return db
      .select()
      .from(recurringTransactions)
      .where(and(...conditions))
      .orderBy(recurringTransactions.nextExecution);
  },

  async findByUserIdPaginated(
    userId: string,
    pagination: PaginationQuery,
    includeInactive = false
  ): Promise<PaginationResult<RecurringTransaction>> {
    const conditions = [eq(recurringTransactions.userId, userId)];
    if (!includeInactive) conditions.push(eq(recurringTransactions.isActive, true));

    const totalResult = await db
      .select({ value: count() })
      .from(recurringTransactions)
      .where(and(...conditions));
    let total = 0;
    const totalRow = totalResult[0];
    if (totalRow) total = totalRow.value;

    const data = await db
      .select()
      .from(recurringTransactions)
      .where(and(...conditions))
      .orderBy(recurringTransactions.nextExecution, recurringTransactions.id)
      .limit(pagination.limit)
      .offset(pagination.offset);

    const page = Math.floor(pagination.offset / pagination.limit) + 1;
    return PaginationHelper.createPaginationResult(data, total, page, pagination.limit);
  },

  async findById(id: string, userId: string): Promise<RecurringTransaction | null> {
    const [recurring] = await db
      .select()
      .from(recurringTransactions)
      .where(and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, userId)))
      .limit(1);
    if (!recurring) return null;
    return recurring;
  },

  async findDueTransactions(now: Date = new Date()): Promise<RecurringTransaction[]> {
    return db
      .select()
      .from(recurringTransactions)
      .where(
        and(eq(recurringTransactions.isActive, true), lte(recurringTransactions.nextExecution, now))
      );
  },

  async update(
    id: string,
    userId: string,
    data: Partial<Omit<NewRecurringTransaction, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
    expectedNextExecution?: Date
  ): Promise<RecurringTransaction | null> {
    const conditions = [eq(recurringTransactions.id, id), eq(recurringTransactions.userId, userId)];
    // Compare-and-set: o cron ou outro PUT avançou o calendário depois da leitura.
    if (expectedNextExecution) {
      conditions.push(eq(recurringTransactions.nextExecution, expectedNextExecution));
    }
    const [updated] = await db
      .update(recurringTransactions)
      .set({ ...data, updatedAt: new Date() })
      .where(and(...conditions))
      .returning();
    if (!updated) return null;
    return updated;
  },

  /**
   * Reserva a execução pendente: só avança se nextExecution ainda é o lido. Duas execuções
   * concorrentes (cron e criação, ou dois crons) leem o mesmo valor; só uma consegue avançar.
   */
  async claimExecution(
    recurring: Pick<
      RecurringTransaction,
      'id' | 'nextExecution' | 'executedInstallments' | 'totalInstallments'
    >,
    nextExecution: Date,
    advanced: number
  ): Promise<boolean> {
    const executed = recurring.executedInstallments + advanced;
    const exhausted =
      recurring.totalInstallments !== null && executed >= recurring.totalInstallments;
    const rows = await db
      .update(recurringTransactions)
      .set({
        nextExecution,
        executedInstallments: executed,
        isActive: !exhausted,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(recurringTransactions.id, recurring.id),
          eq(recurringTransactions.isActive, true),
          eq(recurringTransactions.nextExecution, recurring.nextExecution)
        )
      )
      .returning({ id: recurringTransactions.id });
    return rows.length > 0;
  },

  async moveToDefaultAccount(userId: string, accountId: string): Promise<void> {
    await db
      .update(recurringTransactions)
      .set({ accountId: null, updatedAt: new Date() })
      .where(
        and(
          eq(recurringTransactions.userId, userId),
          eq(recurringTransactions.accountId, accountId)
        )
      );
  },

  async deactivateById(id: string): Promise<boolean> {
    const result = await db
      .update(recurringTransactions)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(recurringTransactions.id, id))
      .returning();
    return result.length > 0;
  },

  async reactivate(
    id: string,
    userId: string,
    nextExecution: Date
  ): Promise<RecurringTransaction | null> {
    const [updated] = await db
      .update(recurringTransactions)
      .set({ isActive: true, nextExecution, updatedAt: new Date() })
      .where(and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, userId)))
      .returning();
    if (!updated) return null;
    return updated;
  },

  async deactivate(id: string, userId: string): Promise<boolean> {
    const result = await db
      .update(recurringTransactions)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, userId)))
      .returning();
    return result.length > 0;
  },

  async delete(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(recurringTransactions)
      .where(and(eq(recurringTransactions.id, id), eq(recurringTransactions.userId, userId)))
      .returning();
    return result.length > 0;
  },

  async findAllActive(): Promise<RecurringTransaction[]> {
    return db.select().from(recurringTransactions).where(eq(recurringTransactions.isActive, true));
  },

  // Sem as do cartão: o que vence é a fatura, lembrada à parte.
  async findUpcomingExpenses(from: Date, to: Date): Promise<RecurringTransaction[]> {
    return db
      .select(getTableColumns(recurringTransactions))
      .from(recurringTransactions)
      .leftJoin(accounts, eq(recurringTransactions.accountId, accounts.id))
      .where(
        and(
          or(isNull(accounts.id), ne(accounts.type, 'credit_card')),
          eq(recurringTransactions.isActive, true),
          eq(recurringTransactions.type, 'expense'),
          gt(recurringTransactions.nextExecution, from),
          lte(recurringTransactions.nextExecution, to)
        )
      )
      .orderBy(recurringTransactions.nextExecution);
  },
} satisfies IRecurringTransactionRepository;

export type { IRecurringTransactionRepository };
