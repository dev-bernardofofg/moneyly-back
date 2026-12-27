import { and, desc, eq, gte, inArray, isNull, lt, or } from 'drizzle-orm';
import { db } from '@infra/db';
import { transfers } from '@infra/db/schema';
import type { NewTransfer, Transfer } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period';
import type { ILinkImportedTransfer } from '../transfer.types';
import type { ITransferRepository } from './ITransferRepository';

export const transferRepository = {
  async create(
    data: Omit<NewTransfer, 'id' | 'createdAt'>,
    executor: DbExecutor = db
  ): Promise<Transfer> {
    const [transfer] = await executor.insert(transfers).values(data).returning();
    if (!transfer) throw new Error('Falha ao criar transferência');
    return transfer;
  },

  // null: outro envio com a mesma chave de idempotência gravou primeiro. Sem chave nunca conflita.
  async createOnce(data: Omit<NewTransfer, 'id' | 'createdAt'>): Promise<Transfer | null> {
    const [transfer] = await db
      .insert(transfers)
      .values(data)
      .onConflictDoNothing({ target: [transfers.userId, transfers.idempotencyKey] })
      .returning();
    if (!transfer) return null;
    return transfer;
  },

  async findByIdempotencyKey(userId: string, key: string): Promise<Transfer | null> {
    const [transfer] = await db
      .select()
      .from(transfers)
      .where(and(eq(transfers.userId, userId), eq(transfers.idempotencyKey, key)));
    if (!transfer) return null;
    return transfer;
  },

  async findByIdAndUserId(id: string, userId: string): Promise<Transfer | null> {
    const [transfer] = await db
      .select()
      .from(transfers)
      .where(and(eq(transfers.id, id), eq(transfers.userId, userId)));
    if (!transfer) return null;
    return transfer;
  },

  async findInRange(userId: string, start: Date, end: Date): Promise<Transfer[]> {
    return db
      .select()
      .from(transfers)
      .where(and(eq(transfers.userId, userId), gte(transfers.date, start), lt(transfers.date, end)))
      .orderBy(desc(transfers.date));
  },

  async findSince(userId: string, since: Date, before?: Date): Promise<Transfer[]> {
    const conditions = [eq(transfers.userId, userId), gte(transfers.date, since)];
    if (before) conditions.push(lt(transfers.date, before));

    return db
      .select()
      .from(transfers)
      .where(and(...conditions));
  },

  async findExternalIds(userId: string, externalIds: string[]): Promise<string[]> {
    if (externalIds.length === 0) return [];
    const rows = await db
      .select({ from: transfers.fromExternalId, to: transfers.toExternalId })
      .from(transfers)
      .where(
        and(
          eq(transfers.userId, userId),
          or(
            inArray(transfers.fromExternalId, externalIds),
            inArray(transfers.toExternalId, externalIds)
          )
        )
      );
    return rows.flatMap((row) => [row.from, row.to]).filter((id): id is string => Boolean(id));
  },

  async linkImported(
    id: string,
    userId: string,
    { type, externalId }: ILinkImportedTransfer,
    executor: DbExecutor = db
  ): Promise<boolean> {
    let isUnlinked = isNull(transfers.toExternalId);
    let data: Partial<NewTransfer> = { toExternalId: externalId };
    if (type === 'expense') {
      isUnlinked = isNull(transfers.fromExternalId);
      data = { fromExternalId: externalId };
    }
    const rows = await executor
      .update(transfers)
      .set(data)
      .where(and(eq(transfers.id, id), eq(transfers.userId, userId), isUnlinked))
      .returning({ id: transfers.id });
    return rows.length > 0;
  },

  async delete(id: string, userId: string): Promise<boolean> {
    const rows = await db
      .delete(transfers)
      .where(and(eq(transfers.id, id), eq(transfers.userId, userId)))
      .returning();
    return rows.length > 0;
  },
} satisfies ITransferRepository;
