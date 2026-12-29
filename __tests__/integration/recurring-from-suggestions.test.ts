import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { spDayString, spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { db } from '@infra/db';
import { recurringTransactions, transactions } from '@infra/db/schema';
import { createFromSuggestionsUseCase } from '@modules/subscription/use-cases/create-from-suggestions.use-case';
import request from 'supertest';
import { app } from '../../src/server';

const SUFFIX = `${Date.now()}`;

const daysAgo = (days: number) => {
  const { year, month, day } = spParts(new Date());
  return spMidnightPlusDays(year, month, day, -days);
};

describe('recurrences from suggestions', () => {
  let token: string;
  let userId: string;
  let categoryId: string;
  let accountId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const itemOf = (title: string, lastDate = daysAgo(10)) => ({
    key: title.toLowerCase(),
    type: 'expense' as const,
    title,
    amount: 5590,
    categoryId,
    accountId,
    frequency: 'monthly' as const,
    dayOfMonth: spParts(lastDate).day,
    lastDate,
    idempotencyKey: randomUUID(),
  });

  const recurrences = () =>
    db.select().from(recurringTransactions).where(eq(recurringTransactions.userId, userId));

  const expense = async (title: string, date: Date) => {
    const res = await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({
        type: 'expense',
        title,
        amount: 5590,
        category: categoryId,
        date: spDayString(date),
      })
      .expect(201);
    return res.body.data.id as string;
  };

  const rowById = async (id: string) => {
    const [row] = await db.select().from(transactions).where(eq(transactions.id, id));
    return row!;
  };

  beforeAll(async () => {
    const signUp = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'From suggestions',
        email: `from-suggestions-${SUFFIX}@test.com`,
        password: 'password123',
      });
    token = signUp.body.data.accessToken;
    userId = signUp.body.data.user.id;
    categoryId = (
      await request(app)
        .post('/categories/create')
        .set(auth())
        .send({ name: `Suggestions ${SUFFIX}` })
    ).body.data.id;
    accountId = (await request(app).get('/accounts').set(auth())).body.data[0].id;
  });

  it('writes nothing when one item has an unknown category', async () => {
    const batch = [itemOf('Alpha Gym'), { ...itemOf('Beta Club'), categoryId: randomUUID() }];

    await expect(createFromSuggestionsUseCase(userId, batch)).rejects.toMatchObject({
      status: 404,
    });
    expect(await recurrences()).toHaveLength(0);
  });

  // Falha dentro da transação: a segunda linha estoura o CHECK de valor do banco.
  it('rolls back the items already inserted when a later insert fails', async () => {
    const batch = [itemOf('Alpha Gym'), { ...itemOf('Beta Club'), amount: -1 }];

    await expect(createFromSuggestionsUseCase(userId, batch)).rejects.toThrow();
    expect(await recurrences()).toHaveLength(0);
  });

  it('returns the same ids on an equal resend', async () => {
    const batch = [itemOf('Gamma Stream'), itemOf('Delta Cloud')];

    const first = await createFromSuggestionsUseCase(userId, batch);
    const second = await createFromSuggestionsUseCase(userId, batch);

    expect(second.map(({ id }) => id)).toEqual(first.map(({ id }) => id));
    expect(first.map(({ statementKey }) => statementKey)).toEqual(['gamma stream', 'delta cloud']);
    expect(await recurrences()).toHaveLength(2);
  });

  it('answers a simultaneous double send with a single row per item', async () => {
    const batch = [itemOf('Epsilon Music')];

    const [first, second] = await Promise.all([
      createFromSuggestionsUseCase(userId, batch),
      createFromSuggestionsUseCase(userId, batch),
    ]);

    expect(second[0]!.id).toBe(first[0]!.id);
    const rows = await recurrences();
    expect(rows.filter(({ title }) => title === 'Epsilon Music')).toHaveLength(1);
  });

  it('links an expense paid one day before and keeps its period', async () => {
    const lastDate = daysAgo(10);
    const paidId = await expense('Zeta Water', spMidnight(daysAgo(11)));
    const before = await rowById(paidId);

    const [created] = await createFromSuggestionsUseCase(userId, [itemOf('Zeta Water', lastDate)]);

    const after = await rowById(paidId);
    expect(after.recurringTransactionId).toBe(created!.id);
    expect(after.periodId).toBe(before.periodId);
    expect(after.categoryId).toBe(before.categoryId);
    expect(after.amount).toBe(before.amount);
  });
});
