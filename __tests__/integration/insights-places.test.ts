import request from 'supertest';
import { app } from '../../src/server';

type Auth = { Authorization: string };

interface IUserFixture {
  auth: Auth;
  categoryId: string;
  checkingId: string;
}

// Período passado de 5 a 5; o cartão fecha dia 25, então a compra e o estorno ficam em abril.
const DAY = '2026-04-10';

describe('GET /overview/insights/places', () => {
  let owner: IUserFixture;
  let other: IUserFixture;
  let periodId: string;
  let otherPeriodId: string;

  const signUp = async (name: string): Promise<IUserFixture> => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name, email: `${name}-${Date.now()}@test.com`, password: 'password123' })
      .expect(201);
    const auth = { Authorization: `Bearer ${res.body.data.accessToken as string}` };
    await request(app)
      .put('/user/financial-period')
      .set(auth)
      .send({ financialDayStart: 5, financialDayEnd: 5 })
      .expect(200);
    const [checking] = (await request(app).get('/accounts').set(auth).expect(200)).body.data;
    const category = await request(app)
      .post('/categories/create')
      .set(auth)
      .send({ name: `Lugares ${Date.now()}` })
      .expect(200);
    return { auth, categoryId: category.body.data.id, checkingId: checking.id };
  };

  const create = async (
    user: IUserFixture,
    type: 'income' | 'expense',
    title: string,
    amount: number,
    accountId = user.checkingId
  ) =>
    (
      await request(app)
        .post('/transactions/create')
        .set(user.auth)
        .send({ type, title, amount, category: user.categoryId, accountId, date: DAY })
        .expect(201)
    ).body.data.periodId as string;

  const places = (query: Record<string, string>) =>
    request(app).get('/overview/insights/places').set(owner.auth).query(query);

  beforeAll(async () => {
    owner = await signUp('places');
    other = await signUp('places-other');
    const card = await request(app)
      .post('/accounts')
      .set(owner.auth)
      .send({ type: 'credit_card', name: 'Cartão Lugares', closingDay: 25, dueDay: 5 })
      .expect(201);
    const cardId = card.body.data.id as string;

    periodId = await create(
      owner,
      'expense',
      'Compra no debito: No estabelecimento PadariaCentral',
      3000
    );
    await create(owner, 'expense', 'Pix enviado: Cp :00000000-PADARIA CENTRAL', 1000);
    await create(owner, 'income', 'Padaria Central', 700);
    await create(owner, 'expense', 'DL*UberRides', 2000, cardId);
    await create(owner, 'expense', 'Uber UBER *TRIP HELP.U', 1500, cardId);
    await create(owner, 'income', 'Uber UBER *TRIP HELP.U', 500, cardId);
    otherPeriodId = await create(other, 'expense', 'Loja Azul', 900);
  });

  it('lists where the money of the category was spent', async () => {
    const res = await places({ periodId, categoryId: owner.categoryId }).expect(200);

    expect(res.body.data).toEqual([
      { name: 'Padaria Central', amount: 4000, count: 2 },
      { name: 'Uber', amount: 3000, count: 2 },
    ]);
  });

  it('counts the same expenses as the history of the insights', async () => {
    const res = await request(app)
      .get('/overview/insights')
      .set(owner.auth)
      .query({ periodId })
      .expect(200);
    const entry = res.body.data.history.find(
      (item: { periodId: string }) => item.periodId === periodId
    );

    expect(entry.categories).toEqual([
      expect.objectContaining({ categoryId: owner.categoryId, amount: 7000, count: 4 }),
    ]);
  });

  it('does not show the period of another user', async () => {
    await places({ periodId: otherPeriodId, categoryId: owner.categoryId }).expect(404);
  });

  it('does not accept the category of another user', async () => {
    await places({ periodId, categoryId: other.categoryId }).expect(404);
  });

  it('requires the category and the period', async () => {
    await places({ periodId }).expect(400);
    await places({ categoryId: owner.categoryId }).expect(400);
  });

  // Fica por último: o lançamento novo entraria na soma conferida pelos testes de cima
  it('still lists the places of a category the user hid', async () => {
    const listed = await request(app).get('/categories/').set(owner.auth).expect(200);
    const global = (listed.body.data as { id: string; isGlobal: boolean }[]).find(
      (category) => category.isGlobal
    );
    if (!global) throw new Error('No global category seeded');
    await create({ ...owner, categoryId: global.id }, 'expense', 'Loja Verde', 1200);
    await request(app).delete(`/categories/delete/${global.id}`).set(owner.auth).expect(200);

    const res = await places({ periodId, categoryId: global.id }).expect(200);

    expect(res.body.data).toEqual([{ name: 'Loja Verde', amount: 1200, count: 1 }]);
  });
});
