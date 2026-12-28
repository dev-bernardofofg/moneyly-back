/**
 * Integração F1 (forecast), F3 (subscriptions), F4 (comparison),
 * F5 (dashboard previews).
 */
import request from 'supertest';
import { app } from '../../src/server';

describe('Insights features (F1/F3/F4/F5)', () => {
  let token: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'Insights User',
        email: `insights${Date.now()}@test.com`,
        password: 'password123',
      });
    token = res.body.data.accessToken;
  });

  describe('GET /overview/forecast (F1)', () => {
    it('401 without token', async () => {
      await request(app).get('/overview/forecast').expect(401);
    });

    it('200 with forecast shape', async () => {
      const r = await request(app)
        .get('/overview/forecast')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(r.body.data.freeBalance).toMatchObject({
        total: expect.any(Number),
        until: expect.any(String),
        confidence: expect.stringMatching(/^(low|medium|high)$/),
        components: expect.any(Object),
        committedAfter: expect.any(Number),
      });
    });
  });

  describe('GET /transactions/subscriptions (F3)', () => {
    it('401 without token', async () => {
      await request(app).get('/transactions/subscriptions').expect(401);
    });

    it('200 array (empty for new user)', async () => {
      const r = await request(app)
        .get('/transactions/subscriptions')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(r.body.data)).toBe(true);
    });
  });

  describe('GET /overview/insights', () => {
    const auth = () => ({ Authorization: `Bearer ${token}` });

    it('401 without token', async () => {
      await request(app).get('/overview/insights').expect(401);
    });

    it('404 for a period of someone else', async () => {
      await request(app)
        .get('/overview/insights')
        .set(auth())
        .query({ periodId: '99999999-9999-9999-9999-999999999999' })
        .expect(404);
    });

    it('sums the period by category, card purchases in the closing period', async () => {
      const category = await request(app)
        .post('/categories/create')
        .set(auth())
        .send({ name: `Insights ${Date.now()}` });
      const card = await request(app)
        .post('/accounts')
        .set(auth())
        .send({ type: 'credit_card', name: 'Cartão Insights', closingDay: 25, dueDay: 5 })
        .expect(201);
      const spend = (body: Record<string, unknown>) =>
        request(app)
          .post('/transactions/create')
          .set(auth())
          .send({ type: 'expense', title: 'Gasto', category: category.body.data.id, ...body })
          .expect(201);

      // Compra de 10/09 no cartão fecha em 25/09 e vence em 05/10: conta no período de setembro.
      const purchase = await spend({
        amount: 4000,
        date: '2026-09-10',
        accountId: card.body.data.id,
      });
      await spend({ amount: 1000, date: '2026-09-25' });

      const r = await request(app)
        .get('/overview/insights')
        .set(auth())
        .query({ periodId: purchase.body.data.periodId })
        .expect(200);

      expect(r.body.data.period.id).toBe(purchase.body.data.periodId);
      expect(r.body.data.spending).toMatchObject({ expense: 5000 });
      expect(r.body.data.categories[0]).toMatchObject({
        categoryId: category.body.data.id,
        amount: 5000,
        share: 100,
      });
      // O atual fecha a janela, mesmo sem movimento.
      expect(r.body.data.history).toHaveLength(2);
      expect(r.body.data.history[0]).toMatchObject({
        periodId: purchase.body.data.periodId,
        isSelected: true,
        expense: 5000,
      });
    });
  });

  // Períodos passados de 5 a 5, num usuário só destes casos.
  describe('GET /overview/insights history', () => {
    let auth: { Authorization: string };
    let categoryId: string;
    let partialId: string;
    let middleId: string;
    let lastId: string;

    const create = async (body: Record<string, unknown>) =>
      (
        await request(app)
          .post('/transactions/create')
          .set(auth)
          .send({ type: 'expense', title: 'Gasto', category: categoryId, ...body })
          .expect(201)
      ).body.data.periodId as string;

    const insightsOf = async (periodId?: string) =>
      (await request(app).get('/overview/insights').set(auth).query({ periodId }).expect(200)).body
        .data;

    const historyIds = (data: { history: { periodId: string }[] }) =>
      data.history.map((item) => item.periodId);

    beforeAll(async () => {
      const signUp = await request(app)
        .post('/auth/sign-up')
        .send({
          name: 'Insights History',
          email: `insights-history${Date.now()}@test.com`,
          password: 'password123',
        });
      auth = { Authorization: `Bearer ${signUp.body.data.accessToken as string}` };
      await request(app)
        .put('/user/financial-period')
        .set(auth)
        .send({ financialDayStart: 5, financialDayEnd: 5 })
        .expect(200);
      const category = await request(app)
        .post('/categories/create')
        .set(auth)
        .send({ name: `Historico ${Date.now()}` });
      categoryId = category.body.data.id;
      const card = await request(app)
        .post('/accounts')
        .set(auth)
        .send({ type: 'credit_card', name: 'Cartão Histórico', closingDay: 25, dueDay: 5 })
        .expect(201);

      // Primeira saída 20 dias depois do início: começo do uso, pela metade.
      partialId = await create({ amount: 9000, date: '2026-03-25' });
      middleId = await create({ amount: 2000, date: '2026-04-06' });
      lastId = await create({ amount: 3000, date: '2026-05-06' });
      await create({ type: 'income', amount: 10000, date: '2026-05-06' });
      await create({ amount: 4000, date: '2026-05-10', accountId: card.body.data.id });
      await create({
        type: 'income',
        amount: 500,
        date: '2026-05-12',
        accountId: card.body.data.id,
      });
    });

    it('leaves a first period that started late out of the average', async () => {
      const data = await insightsOf(lastId);

      expect(data.history.slice(0, 3)).toMatchObject([
        { periodId: partialId, comparable: false, dataThrough: null, isOpen: false },
        { periodId: middleId, comparable: true },
        { periodId: lastId, comparable: true },
      ]);
      expect(data.spending).toMatchObject({ averageExpense: 2000, periodsCompared: 1 });
      expect(data.history[2].categories).toEqual([
        { categoryId, name: expect.any(String), amount: 6500, unposted: 0, count: 2 },
      ]);
    });

    it('keeps the same history when a period in the middle is selected', async () => {
      const latest = await insightsOf();
      const middle = await insightsOf(middleId);

      expect(latest.history).toHaveLength(4);
      expect(historyIds(middle)).toEqual(historyIds(latest));
    });

    it('shows the same income and expense as the dashboard', async () => {
      const { spending } = await insightsOf(lastId);
      const dashboard = await request(app)
        .get('/overview/dashboard')
        .set(auth)
        .query({ periodId: lastId })
        .expect(200);

      expect(spending).toMatchObject({ income: 10000, expense: 6500 });
      expect(dashboard.body.data.stats).toMatchObject({
        totalIncome: spending.income,
        totalExpense: spending.expense,
      });
    });
  });

  describe('GET /overview/dashboard previews (F5)', () => {
    it('additive data.previews present', async () => {
      const r = await request(app)
        .get('/overview/dashboard')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(r.body.data).toHaveProperty('previews');
      expect(r.body.data.previews.subscriptions).toMatchObject({
        count: expect.any(Number),
      });
      expect(r.body.data.previews.comparison).toHaveProperty('signal');
      // contrato R1 intacto
      expect(r.body.data).toHaveProperty('stats');
      expect(r.body.data).toHaveProperty('recentTransactions');
    });
  });
});
