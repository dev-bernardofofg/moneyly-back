import { eq } from 'drizzle-orm';
import { db } from '@infra/db';
import {
  accounts,
  categories,
  recurringTransactions,
  transactions,
  transfers,
  users,
} from '@infra/db/schema';

const SUFFIX = `${Date.now()}`;

const constraintOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    const cause = (error as { cause?: { code?: string; constraint_name?: string } }).cause;
    return { code: cause?.code, constraint: cause?.constraint_name };
  }
  return null;
};

describe('domain constraints of the database', () => {
  let userId: string;
  let accountId: string;
  let otherAccountId: string;
  let categoryId: string;

  beforeAll(async () => {
    const [user] = await db
      .insert(users)
      .values({ name: 'Fulano Teste', email: `constraints-${SUFFIX}@example.com` })
      .returning();
    userId = user!.id;
    const [account] = await db
      .insert(accounts)
      .values({ userId, name: 'Conta A', type: 'checking' })
      .returning();
    accountId = account!.id;
    const [other] = await db
      .insert(accounts)
      .values({ userId, name: 'Conta B', type: 'checking' })
      .returning();
    otherAccountId = other!.id;
    const [category] = await db.insert(categories).values({ userId, name: 'Mercado' }).returning();
    categoryId = category!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, userId));
  });

  const baseTransaction = () => ({
    userId,
    accountId,
    categoryId,
    type: 'expense' as const,
    title: 'Padaria',
    amount: 850,
  });

  it('rejects a transaction with a non-positive amount', async () => {
    const result = await constraintOf(
      db.insert(transactions).values({ ...baseTransaction(), amount: 0 })
    );

    expect(result).toEqual({ code: '23514', constraint: 'transactions_amount_check' });
  });

  it('rejects a transaction with a type outside the enum', async () => {
    const result = await constraintOf(
      db
        .insert(transactions)
        .values({ ...baseTransaction(), type: 'refund' as unknown as 'expense' })
    );

    expect(result?.constraint).toBe('transactions_type_check');
  });

  it('rejects a transfer between the same account', async () => {
    const result = await constraintOf(
      db.insert(transfers).values({
        userId,
        fromAccountId: accountId,
        toAccountId: accountId,
        amount: 100,
        date: new Date('2026-01-10T00:00:00Z'),
      })
    );

    expect(result?.constraint).toBe('transfers_distinct_accounts_check');
  });

  it('rejects a credit card without closing and due day', async () => {
    const result = await constraintOf(
      db.insert(accounts).values({ userId, name: 'Cartão', type: 'credit_card' })
    );

    expect(result?.constraint).toBe('accounts_card_days_check');
  });

  it('rejects a due day outside 1-31', async () => {
    const result = await constraintOf(
      db
        .insert(accounts)
        .values({ userId, name: 'Cartão 2', type: 'credit_card', closingDay: 5, dueDay: 32 })
    );

    expect(result?.constraint).toBe('accounts_due_day_check');
  });

  it('accepts a valid transfer', async () => {
    const result = await constraintOf(
      db.insert(transfers).values({
        userId,
        fromAccountId: accountId,
        toAccountId: otherAccountId,
        amount: 100,
        date: new Date('2026-01-10T00:00:00Z'),
      })
    );

    expect(result).toBeNull();
  });

  it('clears the pointer on the transaction when its recurrence is deleted', async () => {
    const [recurring] = await db
      .insert(recurringTransactions)
      .values({
        userId,
        categoryId,
        type: 'expense',
        title: 'Assinatura',
        amount: 3990,
        frequency: 'monthly',
        dayOfMonth: 5,
        nextExecution: new Date('2026-02-05T00:00:00Z'),
      })
      .returning();
    const [transaction] = await db
      .insert(transactions)
      .values({ ...baseTransaction(), recurringTransactionId: recurring!.id })
      .returning();

    await db.delete(recurringTransactions).where(eq(recurringTransactions.id, recurring!.id));

    const [after] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, transaction!.id));
    expect(after!.recurringTransactionId).toBeNull();
  });

  it('refuses a transaction that points to a recurrence that does not exist', async () => {
    const result = await constraintOf(
      db.insert(transactions).values({
        ...baseTransaction(),
        recurringTransactionId: '00000000-0000-4000-8000-000000000000',
      })
    );

    expect(result?.code).toBe('23503');
  });
});
