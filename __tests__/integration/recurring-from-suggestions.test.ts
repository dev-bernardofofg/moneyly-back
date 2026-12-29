import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  spDayString,
  spMidnight,
  spMidnightOf,
  spMidnightPlusDays,
  spParts,
} from '@core/helpers/dates';
import { db } from '@infra/db';
import { recurringTransactions, transactions } from '@infra/db/schema';
import { recurringTransactionRepository } from '@modules/recurring-transaction/repositories/recurring-transaction.repository';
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

  const entry = async (title: string, date: Date, extra: Record<string, unknown> = {}) => {
    const res = await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({
        type: 'expense',
        title,
        amount: 5590,
        category: categoryId,
        date: spDayString(date),
        ...extra,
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

  it('finds the keys of a batch only for their owner', async () => {
    const batch = [itemOf('Mu Press'), itemOf('Nu Paper')];
    const created = await createFromSuggestionsUseCase(userId, batch);
    const keys = batch.map(({ idempotencyKey }) => idempotencyKey);

    const own = await recurringTransactionRepository.findByIdempotencyKeys(userId, keys);
    const other = await recurringTransactionRepository.findByIdempotencyKeys(randomUUID(), keys);

    expect(own.map(({ id }) => id).sort()).toEqual(created.map(({ id }) => id).sort());
    expect(other).toEqual([]);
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
    const { year, month, day } = spParts(lastDate);
    const paidId = await entry('Zeta Water', spMidnight(daysAgo(11)));
    // Mesma ocorrência da paga e mais perto dela: sem o filtro, uma destas tomaria o lugar.
    const incomeId = await entry('Zeta Water', lastDate, { type: 'income' });
    const takenId = await entry('Zeta Water', lastDate);
    // Fora dos 45 dias, numa ocorrência que só ela pagaria.
    const oldId = await entry('Zeta Water', spMidnightOf(year, month - 2, day));
    const [other] = await createFromSuggestionsUseCase(userId, [itemOf('Theta Rent')]);
    await db
      .update(transactions)
      .set({ recurringTransactionId: other!.id })
      .where(eq(transactions.id, takenId));
    const before = await rowById(paidId);

    const [created] = await createFromSuggestionsUseCase(userId, [itemOf('Zeta Water', lastDate)]);

    const after = await rowById(paidId);
    expect(after.recurringTransactionId).toBe(created!.id);
    expect(after.periodId).toBe(before.periodId);
    expect(after.categoryId).toBe(before.categoryId);
    expect(after.amount).toBe(before.amount);
    expect((await rowById(incomeId)).recurringTransactionId).toBeNull();
    expect((await rowById(oldId)).recurringTransactionId).toBeNull();
    expect((await rowById(takenId)).recurringTransactionId).toBe(other!.id);
  });

  it('keeps the bill due date of a card expense it links', async () => {
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: `Card ${SUFFIX}`, closingDay: 5, dueDay: 12 })
      .expect(201);
    const cardId = card.body.data.id as string;
    const paidId = await entry('Iota Phone', daysAgo(11), { accountId: cardId });
    const before = await rowById(paidId);

    const [created] = await createFromSuggestionsUseCase(userId, [
      { ...itemOf('Iota Phone'), accountId: cardId },
    ]);

    const after = await rowById(paidId);
    expect(after.recurringTransactionId).toBe(created!.id);
    expect(before.billDueDate).not.toBeNull();
    expect(after.billDueDate).toEqual(before.billDueDate);
    expect(after.periodId).toBe(before.periodId);
  });

  it('requires a login on both routes', async () => {
    await request(app).get('/recurring-transactions/suggestions').expect(401);
    await request(app)
      .post('/recurring-transactions/from-suggestions')
      .send({ items: [itemOf('Kappa Press')] })
      .expect(401);
  });

  it('refuses a batch of 51 items and writes nothing', async () => {
    const before = await recurrences();
    const items = Array.from({ length: 51 }, (_, index) => itemOf(`Lambda ${index}`));

    await request(app)
      .post('/recurring-transactions/from-suggestions')
      .set(auth())
      .send({ items })
      .expect(400);

    expect(await recurrences()).toHaveLength(before.length);
  });

  it('suggests a repeated expense, creates it and lists it with the last payment', async () => {
    const lastDate = daysAgo(5);
    await entry('Sigma Internet', daysAgo(36));
    const lastId = await entry('Sigma Internet', lastDate);
    const suggested = async () => {
      const res = await request(app)
        .get('/recurring-transactions/suggestions')
        .set(auth())
        .expect(200);
      const all = res.body.data as { title: string; key: string; accountId: string }[];
      return all.find(({ title }) => title === 'Sigma Internet');
    };
    const suggestion = await suggested();
    expect(suggestion).toMatchObject({ key: 'sigma internet', accountId });

    const res = await request(app)
      .post('/recurring-transactions/from-suggestions')
      .set(auth())
      .send({ items: [{ ...itemOf('Sigma Internet', lastDate), key: suggestion!.key }] })
      .expect(201);
    const id = res.body.data[0].id as string;
    await db
      .update(transactions)
      .set({ recurringTransactionId: id })
      .where(eq(transactions.id, lastId));
    const list = await request(app)
      .get('/recurring-transactions?limit=100')
      .set(auth())
      .expect(200);
    const items = list.body.data as { id: string; title: string; lastPayment: unknown }[];

    expect(await suggested()).toBeUndefined();
    expect(items.find((recurrence) => recurrence.id === id)!.lastPayment).toEqual({
      occurrenceDate: lastDate.toISOString(),
      date: (await rowById(lastId)).date.toISOString(),
      amount: 5590,
    });
    expect(items.find(({ title }) => title === 'Gamma Stream')!.lastPayment).toBeNull();
  });
});
