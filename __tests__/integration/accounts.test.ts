/**
 * Integration tests for accounts and cards (F12, step 1)
 */

import { eq } from 'drizzle-orm';
import request from 'supertest';
import { spDayString, spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { db } from '@infra/db';
import { accounts } from '@infra/db/schema';
import { app } from '../../src/server';

async function signUp(label: string) {
  const res = await request(app)
    .post('/auth/sign-up')
    .send({
      name: `Accounts ${label}`,
      email: `accounts-${label}-${Date.now()}@test.com`,
      password: 'password123',
    });
  return res.body.data.accessToken as string;
}

describe('Accounts', () => {
  let token: string;
  let otherToken: string;
  let categoryId: string;
  let defaultAccountId: string;
  let cardId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    token = await signUp('owner');
    otherToken = await signUp('other');
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Accounts Category ${Date.now()}` });
    categoryId = category.body.data.id;
  });

  it('requires authentication', async () => {
    await request(app).get('/accounts').expect(401);
  });

  it('creates the default account on first listing', async () => {
    const res = await request(app).get('/accounts').set(auth()).expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      name: 'Conta principal',
      type: 'checking',
      isDefault: true,
    });
    defaultAccountId = res.body.data[0].id;
  });

  it('creates a credit card with closing and due days', async () => {
    const res = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Cartão Inter', closingDay: 25, dueDay: 5 })
      .expect(201);

    expect(res.body.data).toMatchObject({ type: 'credit_card', closingDay: 25, dueDay: 5 });
    cardId = res.body.data.id;
  });

  it('requires closing and due days for a credit card', async () => {
    await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Sem datas' })
      .expect(400);
  });

  it('rejects a duplicate name ignoring case', async () => {
    await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'checking', name: 'cartão inter' })
      .expect(409);
  });

  it('rejects closing and due days on a checking account', async () => {
    await request(app)
      .put(`/accounts/${defaultAccountId}`)
      .set(auth())
      .send({ closingDay: 10 })
      .expect(400);
  });

  it('does not let another user see or change the card', async () => {
    const other = await request(app)
      .get('/accounts')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(other.body.data.map((account: { id: string }) => account.id)).not.toContain(cardId);

    await request(app)
      .put(`/accounts/${cardId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ name: 'Hijack' })
      .expect(404);
  });

  it('puts transactions without account in the default account', async () => {
    const res = await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({ type: 'expense', title: 'Padaria', amount: 10, category: categoryId })
      .expect(201);

    expect(res.body.data.accountId).toBe(defaultAccountId);
  });

  it('creates a transaction in the chosen card and filters by account', async () => {
    await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({ type: 'expense', title: 'Uber', amount: 25, category: categoryId, accountId: cardId })
      .expect(201);

    const res = await request(app)
      .get('/transactions/')
      .set(auth())
      .query({ page: 1, limit: 50, accountId: cardId })
      .expect(200);

    expect(res.body.data.map((transaction: { title: string }) => transaction.title)).toEqual([
      'Uber',
    ]);
  });

  it('rejects an account that belongs to another user', async () => {
    await request(app)
      .post('/transactions/create')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        type: 'expense',
        title: 'Invasão',
        amount: 5,
        category: categoryId,
        accountId: cardId,
      })
      .expect(404);
  });

  it('refuses to delete the default account', async () => {
    await request(app).delete(`/accounts/${defaultAccountId}`).set(auth()).expect(400);
  });

  it('soft deletes a card and hides it from the list', async () => {
    await request(app).delete(`/accounts/${cardId}`).set(auth()).expect(200);

    const res = await request(app).get('/accounts').set(auth()).expect(200);
    expect(res.body.data.map((account: { id: string }) => account.id)).not.toContain(cardId);
  });
});

describe('Credit card billing period', () => {
  let token: string;
  let categoryId: string;
  let cardId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });

  const create = async (body: Record<string, unknown>) => {
    const res = await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({ type: 'expense', title: 'Compra', amount: 10, category: categoryId, ...body })
      .expect(201);
    return res.body.data as { id: string; periodId: string; date: string };
  };

  // Período de referência: uma transação de conta corrente no próprio dia.
  const periodOf = async (date: string) => (await create({ date })).periodId;

  beforeAll(async () => {
    token = await signUp('billing');
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Billing Category ${Date.now()}` });
    categoryId = category.body.data.id;
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Cartão Fatura', closingDay: 25, dueDay: 5 })
      .expect(201);
    cardId = card.body.data.id;
  });

  it('puts a card purchase in the period its bill closes', async () => {
    const purchase = await create({ date: '2026-09-10', accountId: cardId });

    expect(purchase.periodId).toBe(await periodOf('2026-09-25'));
    expect(purchase.date.slice(0, 10)).toBe('2026-09-10');
  });

  it('keeps a card purchase on its bill when the closing day changes', async () => {
    const purchase = await create({ date: '2026-08-12', accountId: cardId });
    expect(purchase.periodId).toBe(await periodOf('2026-08-25'));

    // Vencimento como veio no arquivo, um dia antes do dia do cartão.
    await db
      .update(accounts)
      .set({ lastImportDueDate: spMidnight('2026-09-04') })
      .where(eq(accounts.id, cardId));

    const changed = await request(app)
      .put(`/accounts/${cardId}`)
      .set(auth())
      .send({ closingDay: 5 })
      .expect(200);
    expect(changed.body.data.lastImportDueDate).toBe(spMidnight('2026-09-05').toISOString());

    const res = await request(app)
      .get('/transactions/')
      .set(auth())
      .query({ page: 1, limit: 100, accountId: cardId })
      .expect(200);
    const kept = res.body.data.find(
      (transaction: { id: string }) => transaction.id === purchase.id
    );
    expect(kept.periodId).toBe(await periodOf('2026-08-05'));
  });

  it('recalculates the period when a transaction moves to the card', async () => {
    const transaction = await create({ date: '2026-09-01' });

    const res = await request(app)
      .put(`/transactions/${transaction.id}`)
      .set(auth())
      .send({ accountId: cardId })
      .expect(200);

    // O teste anterior deixou o fechamento no dia 5.
    expect(res.body.data.periodId).toBe(await periodOf('2026-09-05'));
  });
});

describe('GET /overview/card-bills', () => {
  let token: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('groups the bill that closes in the period by card and category', async () => {
    token = await signUp('bills');
    const food = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Comida ${Date.now()}` });
    const ride = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Corrida ${Date.now()}` });
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Cartão Bills', closingDay: 25, dueDay: 5 })
      .expect(201);
    const cardId = card.body.data.id;

    const spend = (category: string, amount: number, date: string, accountId?: string) =>
      request(app)
        .post('/transactions/create')
        .set(auth())
        .send({ type: 'expense', title: 'Compra', amount, category, date, accountId })
        .expect(201);

    // Compras de setembro (antes do fechamento 25) fecham em 25/09 e vencem em 05/10.
    await spend(food.body.data.id, 40, '2026-09-10', cardId);
    await spend(food.body.data.id, 10, '2026-09-11', cardId);
    await spend(ride.body.data.id, 25, '2026-09-12', cardId);
    // Conta corrente não entra nas faturas.
    const reference = await spend(food.body.data.id, 99, '2026-09-25');

    const res = await request(app)
      .get('/overview/card-bills')
      .set(auth())
      .query({ periodId: reference.body.data.periodId })
      .expect(200);

    expect(res.body.data.total).toBe(75);
    expect(res.body.data.bills).toEqual([
      expect.objectContaining({
        accountId: cardId,
        name: 'Cartão Bills',
        total: 75,
        categories: [
          expect.objectContaining({ categoryId: food.body.data.id, amount: 50 }),
          expect.objectContaining({ categoryId: ride.body.data.id, amount: 25 }),
        ],
      }),
    ]);
  });

  it('requires authentication', async () => {
    await request(app).get('/overview/card-bills').expect(401);
  });
});

describe('Opening balance', () => {
  let token: string;
  let categoryId: string;
  let defaultId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const spend = (amount: number, date: string) =>
    request(app)
      .post('/transactions/create')
      .set(auth())
      .send({ type: 'expense', title: 'Gasto', amount, category: categoryId, date })
      .expect(201);

  beforeAll(async () => {
    token = await signUp('opening');
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Opening ${Date.now()}` });
    categoryId = category.body.data.id;
    defaultId = (await request(app).get('/accounts').set(auth())).body.data[0].id;
  });

  it('rejects an opening balance on a card and a future date', async () => {
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Cartão Saldo', closingDay: 25, dueDay: 5 })
      .expect(201);

    await request(app)
      .put(`/accounts/${card.body.data.id}`)
      .set(auth())
      .send({ openingBalance: 100, openingBalanceDate: '2026-09-01' })
      .expect(400);
    await request(app)
      .put(`/accounts/${defaultId}`)
      .set(auth())
      .send({ openingBalance: 100, openingBalanceDate: '2999-01-01' })
      .expect(400);
  });

  it('carries the balance and later flows into the free balance', async () => {
    await spend(50, '2026-08-20'); // antes do saldo: já está nele
    await spend(30, '2026-09-10'); // período anterior, depois do saldo
    await spend(100, spDayString(new Date()));

    const account = await request(app)
      .put(`/accounts/${defaultId}`)
      .set(auth())
      .send({ openingBalance: 1000, openingBalanceDate: '2026-09-01' })
      .expect(200);
    expect(account.body.data).toMatchObject({ openingBalance: 1000 });

    const res = await request(app).get('/overview/forecast').set(auth()).expect(200);

    expect(res.body.data.freeBalance.components.accountsBalance).toBe(870);
    expect(res.body.data.freeBalance.total).toBe(870);
  });

  it('removes the opening balance when the date is cleared', async () => {
    await request(app)
      .put(`/accounts/${defaultId}`)
      .set(auth())
      .send({ openingBalanceDate: null })
      .expect(200);

    const res = await request(app).get('/overview/forecast').set(auth()).expect(200);
    expect(res.body.data.freeBalance.components.accountsBalance).toBe(0);
  });
});

describe('Opening balance counts as the end of its day', () => {
  let token: string;
  let categoryId: string;
  let mainId: string;
  let otherId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const dayAt = (offset: number) => {
    const { year, month, day } = spParts(new Date());
    return spDayString(spMidnightPlusDays(year, month, day, offset));
  };

  const spend = (amount: number, date: string) =>
    request(app)
      .post('/transactions/create')
      .set(auth())
      .send({ type: 'expense', title: 'Gasto', amount, category: categoryId, date })
      .expect(201);

  const transfer = (amount: number, date: string) =>
    request(app)
      .post('/transfers')
      .set(auth())
      .send({ fromAccountId: otherId, toAccountId: mainId, amount, date })
      .expect(201);

  const balances = async () => {
    const res = await request(app).get('/accounts').set(auth()).expect(200);
    const byId = new Map<string, number>(
      res.body.data.map((row: { id: string; currentBalance: number }) => [
        row.id,
        row.currentBalance,
      ])
    );
    return { main: byId.get(mainId), other: byId.get(otherId) };
  };

  beforeAll(async () => {
    token = await signUp('end-of-day');
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `End of day ${Date.now()}` });
    categoryId = category.body.data.id;
    mainId = (await request(app).get('/accounts').set(auth())).body.data[0].id;
    otherId = (
      await request(app)
        .post('/accounts')
        .set(auth())
        .send({
          type: 'checking',
          name: 'Outra',
          openingBalance: 100000,
          openingBalanceDate: dayAt(-3),
        })
        .expect(201)
    ).body.data.id;
    await request(app)
      .put(`/accounts/${mainId}`)
      .set(auth())
      .send({ openingBalance: 100000, openingBalanceDate: dayAt(-3) })
      .expect(200);
  });

  it('ignores what happened on the balance date', async () => {
    await spend(1000, dayAt(-3));
    await transfer(2000, dayAt(-3));

    expect(await balances()).toEqual({ main: 100000, other: 100000 });
  });

  it('counts what happened on the following day', async () => {
    await spend(1000, dayAt(-2));
    await transfer(2000, dayAt(-2));

    expect(await balances()).toEqual({ main: 101000, other: 98000 });
  });
});

describe('Card recurrences', () => {
  let token: string;
  let categoryId: string;
  let cardId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    token = await signUp('card-recurring');
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Card Recurring ${Date.now()}` });
    categoryId = category.body.data.id;
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Cartão Assinaturas', closingDay: 25, dueDay: 5 })
      .expect(201);
    cardId = card.body.data.id;
  });

  it('keeps the card on the recurrence without creating transactions', async () => {
    const recurring = await request(app)
      .post('/recurring-transactions')
      .set(auth())
      .send({
        type: 'expense',
        title: 'Streaming',
        amount: 5590,
        categoryId,
        accountId: cardId,
        frequency: 'monthly',
        totalInstallments: 1,
        startDate: '2026-09-10T03:00:00.000Z',
      })
      .expect(201);
    expect(recurring.body.data.accountId).toBe(cardId);

    const history = await request(app)
      .get(`/recurring-transactions/${recurring.body.data.id}/transactions`)
      .set(auth())
      .expect(200);
    expect(history.body.data).toHaveLength(0);
  });

  it('moves recurrences to the default account when the card is removed', async () => {
    const recurring = await request(app)
      .post('/recurring-transactions')
      .set(auth())
      .send({
        type: 'expense',
        title: 'Academia',
        amount: 10700,
        categoryId,
        accountId: cardId,
        frequency: 'monthly',
        // dentro da janela de datas aceitas pelo schema (até 5 anos à frente)
        startDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .expect(201);

    await request(app).delete(`/accounts/${cardId}`).set(auth()).expect(200);

    const list = await request(app).get('/recurring-transactions').set(auth()).expect(200);
    const moved = list.body.data.find((item: { id: string }) => item.id === recurring.body.data.id);
    expect(moved.accountId).toBeNull();
  });
});
