/**
 * Integration tests for a card refund taken off the expenses of the period
 */

import { eq } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import { transactions } from '@infra/db/schema';
import { getPeriodProjectionUseCase } from '@modules/period-projection/use-cases/get-period-projection.use-case';
import { app } from '../../src/server';

type Auth = { Authorization: string };

// Período de 5 a 5; cartão fecha dia 25 e vence dia 5: a compra de 10/10 fecha em 25/10, mesmo
// período do lançamento de 30/10 na conta corrente.
const CARD_DAY = '2026-10-10';
const CHECKING_DAY = '2026-10-30';
const TOTALS = { income: 50000, expense: 12000 };

describe('Card refund', () => {
  let auth: Auth;
  let periodId: string;
  let userId: string;

  const create = async (
    type: 'income' | 'expense',
    amount: number,
    accountId: string,
    date: string,
    category: string
  ) =>
    (
      await request(app)
        .post('/transactions/create')
        .set(auth)
        .send({ type, title: `${type} ${amount}`, amount, category, accountId, date })
        .expect(201)
    ).body.data.id as string;

  beforeAll(async () => {
    const signUp = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'card-refund',
        email: `card-refund${Date.now()}@test.com`,
        password: 'password123',
      });
    auth = { Authorization: `Bearer ${signUp.body.data.accessToken as string}` };
    await request(app)
      .put('/user/financial-period')
      .set(auth)
      .send({ financialDayStart: 5, financialDayEnd: 5 })
      .expect(200);
    const [checking] = (await request(app).get('/accounts').set(auth)).body.data;
    userId = checking.userId;
    const card = await request(app)
      .post('/accounts')
      .set(auth)
      .send({ type: 'credit_card', name: 'Cartão Estorno', closingDay: 25, dueDay: 5 })
      .expect(201);
    const category = await request(app)
      .post('/categories/create')
      .set(auth)
      .send({ name: `Viagem ${Date.now()}` });
    const categoryId = category.body.data.id as string;

    const purchaseId = await create('expense', 10000, card.body.data.id, CARD_DAY, categoryId);
    await create('income', 3000, card.body.data.id, CARD_DAY, categoryId);
    await create('income', 50000, checking.id, CHECKING_DAY, categoryId);
    await create('expense', 5000, checking.id, CHECKING_DAY, categoryId);

    const [purchase] = await db
      .select({ periodId: transactions.periodId })
      .from(transactions)
      .where(eq(transactions.id, purchaseId));
    periodId = purchase!.periodId!;
  });

  it('takes the refund off the expenses of the dashboard', async () => {
    const res = await request(app)
      .get('/overview/dashboard')
      .query({ periodId })
      .set(auth)
      .expect(200);

    expect(res.body.data.stats).toMatchObject({
      totalIncome: TOTALS.income,
      totalExpense: TOTALS.expense,
      balance: TOTALS.income - TOTALS.expense,
    });
    expect(res.body.data.chart.data).toEqual([
      expect.objectContaining({ income: TOTALS.income, expense: TOTALS.expense }),
    ]);
  });

  it('takes the refund off the expenses of the transaction list', async () => {
    const res = await request(app).get('/transactions').query({ periodId }).set(auth).expect(200);

    expect(res.body.data.summary).toMatchObject({
      totalIncome: TOTALS.income,
      totalExpense: TOTALS.expense,
    });
  });

  it('takes the refund off the expenses of the summaries', async () => {
    const summary = await request(app).get('/transactions/summary').set(auth).expect(200);

    expect(summary.body.data).toMatchObject({
      totalIncome: TOTALS.income,
      totalExpenses: TOTALS.expense,
      balance: TOTALS.income - TOTALS.expense,
    });
  });

  it('takes the refund off the realized expenses of the projection', async () => {
    const { realized } = await getPeriodProjectionUseCase(userId, periodId);

    expect(realized).toMatchObject({ income: TOTALS.income, expense: TOTALS.expense });
  });
});
