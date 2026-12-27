import { eq } from 'drizzle-orm';
import request from 'supertest';
import { spDayString, spMidnight } from '@core/helpers/dates';
import { db } from '@infra/db';
import { accounts, financialPeriods } from '@infra/db/schema';
import { app } from '../../src/server';

type Auth = { Authorization: string };

// Períodos passados de 5 a 5. O cartão fecha dia 25: compra e estorno de abril ficam em abril.
describe('GET /overview/insights samePoint', () => {
  let auth: Auth;
  let categoryId: string;
  let checkingId: string;
  let cardId: string;

  const create = async (
    type: 'income' | 'expense',
    amount: number,
    date: string,
    accountId = checkingId
  ) =>
    (
      await request(app)
        .post('/transactions/create')
        .set(auth)
        .send({ type, title: `${type} ${amount}`, amount, category: categoryId, accountId, date })
        .expect(201)
    ).body.data.periodId as string;

  const setDataThrough = (accountId: string, day: string) =>
    db
      .update(accounts)
      .set({ dataThrough: spMidnight(day) })
      .where(eq(accounts.id, accountId));

  const startDayOf = async (periodId: string) => {
    const [period] = await db
      .select({ startDate: financialPeriods.startDate })
      .from(financialPeriods)
      .where(eq(financialPeriods.id, periodId));
    return spDayString(period!.startDate);
  };

  // Um usuário por caso: os lançamentos de um mudariam os períodos do outro.
  beforeEach(async () => {
    const signUp = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'same-point',
        email: `same-point${Date.now()}@test.com`,
        password: 'password123',
      });
    auth = { Authorization: `Bearer ${signUp.body.data.accessToken as string}` };
    await request(app)
      .put('/user/financial-period')
      .set(auth)
      .send({ financialDayStart: 5, financialDayEnd: 5 })
      .expect(200);
    const [checking] = (await request(app).get('/accounts').set(auth)).body.data;
    checkingId = checking.id;
    const card = await request(app)
      .post('/accounts')
      .set(auth)
      .send({ type: 'credit_card', name: 'Cartão Mesmo Ponto', closingDay: 25, dueDay: 5 })
      .expect(201);
    cardId = card.body.data.id;
    // Sem extrato e sem lançamento: não pode puxar o `through` para hoje.
    await request(app)
      .post('/accounts')
      .set(auth)
      .send({ type: 'savings', name: 'Caixinha Mesmo Ponto' })
      .expect(201);
    const category = await request(app)
      .post('/categories/create')
      .set(auth)
      .send({ name: `Ponto ${Date.now()}` });
    categoryId = category.body.data.id;
  });

  it('cuts each account at its own statement and the card by its bill cycle', async () => {
    const previousId = await create('income', 160000, '2026-03-05');
    await create('expense', 15000, '2026-03-10', cardId);
    await create('expense', 15000, '2026-03-13', cardId);
    // Fora: 23º dia da fatura anterior, e a atual está coberta até o 19º.
    await create('expense', 4000, '2026-03-16', cardId);
    // Primeira saída perto do início: senão março seria um começo pela metade.
    await create('expense', 10000, '2026-03-06');
    // Último dia dentro do corte anterior: um corte um dia mais curto perderia este valor.
    await create('expense', 50000, '2026-03-14');
    await create('expense', 9000, '2026-03-15');
    await create('income', 40000, '2026-03-15');

    const periodId = await create('income', 200000, '2026-04-05');
    await create('expense', 20000, '2026-04-10', cardId);
    // Entrada no cartão é estorno.
    await create('income', 5000, '2026-04-12', cardId);
    await create('expense', 3000, '2026-04-13', cardId);
    await create('expense', 30000, '2026-04-14');
    await create('expense', 7000, '2026-04-15');
    await create('income', 50000, '2026-04-15');

    await setDataThrough(checkingId, '2026-04-14');
    await setDataThrough(cardId, '2026-04-12');

    expect(await startDayOf(previousId)).toBe('2026-03-05');
    expect(await startDayOf(periodId)).toBe('2026-04-05');

    const res = await request(app)
      .get('/overview/insights')
      .set(auth)
      .query({ periodId })
      .expect(200);

    // O período inteiro, para contraste com o corte.
    expect(res.body.data.spending).toMatchObject({ income: 250000, expense: 55000 });
    // Conta: até 14/04 (10º dia do período), contra até 14/03.
    // Cartão: a fatura do período começa em 25/03 e está coberta até 12/04 (19º dia). A anterior
    // começa em 25/02: o 19º dia é 15/03.
    // Atual: 200000 de entrada; 30000 + 20000 - 5000 = 45000 de saída.
    // Anterior: 160000 de entrada; 60000 + 15000 + 15000 = 90000 de saída.
    expect(res.body.data.spending.samePoint).toEqual({
      through: '2026-04-14T03:00:00.000Z',
      incomeDeltaPct: 25,
      expenseDeltaPct: -50,
    });
  });

  it('has no same point when the previous period started late', async () => {
    await create('income', 160000, '2026-03-05');
    // 9 dias depois do início.
    const previousId = await create('expense', 60000, '2026-03-14');
    const periodId = await create('expense', 30000, '2026-04-14');
    await setDataThrough(checkingId, '2026-04-14');

    const res = await request(app)
      .get('/overview/insights')
      .set(auth)
      .query({ periodId })
      .expect(200);

    expect(res.body.data.history[0]).toMatchObject({ periodId: previousId, comparable: false });
    expect(res.body.data.spending.samePoint).toBeNull();
  });
});
