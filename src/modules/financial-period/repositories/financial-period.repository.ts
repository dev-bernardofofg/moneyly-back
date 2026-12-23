import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  notExists,
  sql,
  type SQL,
} from 'drizzle-orm';
import { db } from '@infra/db';
import {
  accounts,
  financialPeriods,
  notifications,
  recurringTransactions,
  transactions,
  users,
} from '@infra/db/schema';
import type { FinancialPeriod } from '@infra/db/schema.types';
import type {
  DbExecutor,
  DbTransaction,
  IWrittenRow,
  PeriodOpenState,
  PeriodRange,
  PeriodWindow,
  RebucketRow,
  RebucketScope,
  StoredFinancialPeriodWithTransactionCount,
} from '../financial-period.types';
import type { IFinancialPeriodRepository } from './IFinancialPeriodRepository';

export const financialPeriodRepository = {
  async findOpen(userId: string): Promise<FinancialPeriod | undefined> {
    const [open] = await db
      .select()
      .from(financialPeriods)
      .where(and(eq(financialPeriods.userId, userId), isNotNull(financialPeriods.expectedEnd)))
      .orderBy(desc(financialPeriods.startDate))
      .limit(1);
    return open;
  },

  async findTimeline(userId: string, executor: DbExecutor = db): Promise<FinancialPeriod[]> {
    return executor
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.userId, userId))
      .orderBy(financialPeriods.startDate);
  },

  // Quem grava a linha do tempo do usuário (extensão, primeiro acesso, períodos que faltam, script de
  // migração) se enfileira até o fim da transação.
  async lockTimeline(tx: DbTransaction, userId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
  },

  async withTimelineLock<T>(userId: string, work: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      await this.lockTimeline(tx, userId);
      return work(tx);
    });
  },

  async insertPeriods(
    tx: DbTransaction,
    userId: string,
    ranges: PeriodRange[]
  ): Promise<FinancialPeriod[]> {
    if (ranges.length === 0) return [];
    return tx
      .insert(financialPeriods)
      .values(
        ranges.map(({ startDate, endDate }) => ({ userId, startDate, endDate, isActive: true }))
      )
      .returning();
  },

  async setRange(
    tx: DbTransaction,
    userId: string,
    { id, startDate, endDate }: PeriodWindow
  ): Promise<void> {
    await tx
      .update(financialPeriods)
      .set({ startDate, endDate, updatedAt: sql`now()` })
      .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, id)));
  },

  // Trocar os dias desativava períodos: o aberto precisa aparecer na lista.
  async markOpen(tx: DbTransaction, userId: string, id: string, expectedEnd: Date): Promise<void> {
    await tx
      .update(financialPeriods)
      .set({ expectedEnd, isActive: true, updatedAt: sql`now()` })
      .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, id)));
  },

  async setOpenState(
    tx: DbTransaction,
    userId: string,
    id: string,
    { expectedEnd, previousExpectedEnd }: PeriodOpenState
  ): Promise<void> {
    await tx
      .update(financialPeriods)
      .set({ expectedEnd, previousExpectedEnd, updatedAt: sql`now()` })
      .where(and(eq(financialPeriods.userId, userId), eq(financialPeriods.id, id)));
  },

  async findRebucketRows(
    tx: DbTransaction,
    userId: string,
    scope: RebucketScope
  ): Promise<RebucketRow[]> {
    let ids: string[];
    let filter: SQL;
    if ('periodIds' in scope) {
      ids = scope.periodIds;
      filter = inArray(transactions.periodId, ids);
    } else {
      ids = scope.rowIds;
      filter = inArray(transactions.id, ids);
    }
    if (ids.length === 0) return [];
    return tx
      .select({
        id: transactions.id,
        periodId: transactions.periodId,
        date: transactions.date,
        billDueDate: transactions.billDueDate,
        accountType: accounts.type,
        closingDay: accounts.closingDay,
        dueDay: accounts.dueDay,
        recurrenceType: recurringTransactions.type,
        recurrenceFrequency: recurringTransactions.frequency,
        dayOfMonth: recurringTransactions.dayOfMonth,
        nextExecution: recurringTransactions.nextExecution,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(
        recurringTransactions,
        eq(transactions.recurringTransactionId, recurringTransactions.id)
      )
      .where(and(eq(transactions.userId, userId), filter));
  },

  async findRowsWrittenSince(since: Date): Promise<IWrittenRow[]> {
    return db
      .select({ id: transactions.id, userId: transactions.userId })
      .from(transactions)
      .where(gte(transactions.updatedAt, since));
  },

  async setTransactionsPeriod(
    tx: DbTransaction,
    userId: string,
    ids: string[],
    periodId: string
  ): Promise<void> {
    if (ids.length === 0) return;
    await tx
      .update(transactions)
      .set({ periodId, updatedAt: sql`now()` })
      .where(and(eq(transactions.userId, userId), inArray(transactions.id, ids)));
  },

  async moveNotifications(
    tx: DbTransaction,
    userId: string,
    fromIds: string[],
    toId: string
  ): Promise<void> {
    if (fromIds.length === 0) return;
    await tx
      .update(notifications)
      .set({ periodId: toId })
      .where(and(eq(notifications.userId, userId), inArray(notifications.periodId, fromIds)));
  },

  // Apagar período apaga em cascata as transações e notificações dele: só sai vazio. A escrita
  // resolve o período fora da trava; travar a linha antes espera o insert em curso terminar, e o
  // delete seguinte já o enxerga em vez de levá-lo junto na cascata.
  async deleteEmptyPeriods(tx: DbTransaction, userId: string, ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    await tx
      .select({ id: financialPeriods.id })
      .from(financialPeriods)
      .where(and(eq(financialPeriods.userId, userId), inArray(financialPeriods.id, ids)))
      .for('update');
    const deleted = await tx
      .delete(financialPeriods)
      .where(
        and(
          eq(financialPeriods.userId, userId),
          inArray(financialPeriods.id, ids),
          notExists(
            tx
              .select({ id: transactions.id })
              .from(transactions)
              .where(eq(transactions.periodId, financialPeriods.id))
          ),
          notExists(
            tx
              .select({ id: notifications.id })
              .from(notifications)
              .where(eq(notifications.periodId, financialPeriods.id))
          )
        )
      )
      .returning({ id: financialPeriods.id });
    return deleted.length;
  },

  // Inativo sem lançamento fica de fora por padrão; a fatura informada ainda pode cair nele.
  async findAllByUserWithTransactionCount(
    userId: string,
    includeInactive = false
  ): Promise<StoredFinancialPeriodWithTransactionCount[]> {
    const periods = await db
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.userId, userId))
      .orderBy(desc(financialPeriods.startDate));

    if (periods.length === 0) return [];

    const counts = await db
      .select({ periodId: transactions.periodId, total: count() })
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .groupBy(transactions.periodId);

    const countMap = new Map(counts.map((c) => [c.periodId, Number(c.total)]));
    return periods
      .map((p) => {
        let transactionCount = 0;
        const counted = countMap.get(p.id);
        if (counted != null) transactionCount = counted;
        return { ...p, transactionCount };
      })
      .filter((p) => includeInactive || p.isActive || p.expectedEnd || p.transactionCount > 0);
  },

  async findById(periodId: string, userId: string): Promise<FinancialPeriod | undefined> {
    const [period] = await db
      .select()
      .from(financialPeriods)
      .where(and(eq(financialPeriods.id, periodId), eq(financialPeriods.userId, userId)))
      .limit(1);
    return period;
  },

  // Lê direto da tabela users: importar o módulo user fecharia ciclo, porque user depende deste.
  async findUserPeriodDays(userId: string) {
    const [days] = await db
      .select({
        financialDayStart: users.financialDayStart,
        financialDayEnd: users.financialDayEnd,
      })
      .from(users)
      .where(eq(users.id, userId));
    return days;
  },
} satisfies IFinancialPeriodRepository;

export type { IFinancialPeriodRepository };
