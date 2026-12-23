import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { db } from '@infra/db';
import { accounts } from '@infra/db/schema';
import type { Account } from '@infra/db/schema.types';
import type { DbExecutor } from '@modules/financial-period/financial-period.types';
import { DEFAULT_ACCOUNT_NAME } from '../account.constants';
import type {
  AccountCreate,
  AccountImportRecord,
  AccountUpdate,
  IAccountRepository,
} from './IAccountRepository';

export const accountRepository = {
  // null: o nome já é de outra conta ativa do usuário (índice único, corrida de duplo envio).
  async create(data: AccountCreate): Promise<Account | null> {
    const [account] = await db.insert(accounts).values(data).onConflictDoNothing().returning();
    if (!account) return null;
    return account;
  },

  async findActiveByUserId(userId: string): Promise<Account[]> {
    return db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.isActive, true)))
      .orderBy(desc(accounts.isDefault), asc(accounts.name));
  },

  async findActiveCards(): Promise<Account[]> {
    return db
      .select()
      .from(accounts)
      .where(and(eq(accounts.type, 'credit_card'), eq(accounts.isActive, true)));
  },

  async findAllActive(): Promise<Account[]> {
    return db.select().from(accounts).where(eq(accounts.isActive, true));
  },

  async findAllByUserId(userId: string): Promise<Account[]> {
    return db.select().from(accounts).where(eq(accounts.userId, userId));
  },

  async findByIdAndUserId(id: string, userId: string): Promise<Account | null> {
    const [account] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
    if (account == null) return null;
    return account;
  },

  async findActiveByName(userId: string, name: string): Promise<Account | null> {
    const [account] = await db
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isActive, true),
          sql`lower(${accounts.name}) = lower(${name})`
        )
      );
    if (account == null) return null;
    return account;
  },

  async findByStatementKey(userId: string, key: string): Promise<Account | null> {
    const [account] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.statementKey, key)));
    if (account == null) return null;
    return account;
  },

  // GREATEST: reenviar um extrato antigo nunca recua a cobertura já registrada.
  // Sem statementKey mudam só a cobertura e o período do último arquivo. A chave é única por
  // usuário: quem a tinha perde, a última escolha vence.
  async recordImport(
    id: string,
    userId: string,
    data: AccountImportRecord,
    executor: DbExecutor = db
  ): Promise<void> {
    await executor.transaction(async (tx) => {
      if (data.statementKey) {
        await tx
          .update(accounts)
          .set({ statementKey: null, updatedAt: new Date() })
          .where(
            and(
              eq(accounts.userId, userId),
              eq(accounts.statementKey, data.statementKey),
              ne(accounts.id, id)
            )
          );
      }
      const changes: PgUpdateSetSource<typeof accounts> = {
        dataThrough: sql`greatest(${accounts.dataThrough}, ${data.through.toISOString()}::timestamp)`,
        lastImportFrom: data.from,
        lastImportThrough: data.through,
        lastImportDueDate: data.dueDate,
        updatedAt: new Date(),
      };
      if (data.statementKey) changes.statementKey = data.statementKey;
      await tx
        .update(accounts)
        .set(changes)
        .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
    });
  },

  async findDefault(userId: string): Promise<Account | null> {
    const [account] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), eq(accounts.isDefault, true)));
    if (account == null) return null;
    return account;
  },

  // Índice único parcial (user_id) WHERE is_default: requisições concorrentes criam uma só.
  async ensureDefault(userId: string): Promise<Account> {
    const existing = await accountRepository.findDefault(userId);
    if (existing) return existing;

    await db
      .insert(accounts)
      .values({ userId, name: DEFAULT_ACCOUNT_NAME, type: 'checking', isDefault: true })
      .onConflictDoNothing();

    const created = await accountRepository.findDefault(userId);
    if (!created) throw new Error('Falha ao criar conta padrão');
    return created;
  },

  async update(
    id: string,
    userId: string,
    data: AccountUpdate,
    executor: DbExecutor = db
  ): Promise<Account | null> {
    const [account] = await executor
      .update(accounts)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)))
      .returning();
    if (account == null) return null;
    return account;
  },
} satisfies IAccountRepository;

export type { IAccountRepository };
