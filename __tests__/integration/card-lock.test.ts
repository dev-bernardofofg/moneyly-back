import request from 'supertest';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardLockRepository } from '@modules/account/repositories/card-lock.repository';
import { app } from '../../src/server';

const SETTLE_MS = 300;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Card lock', () => {
  let token: string;
  let categoryId: string;
  let userId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const createCard = async (name: string) =>
    (
      await request(app)
        .post('/accounts')
        .set(auth())
        .send({ type: 'credit_card', name, closingDay: 25, dueDay: 5 })
        .expect(201)
    ).body.data.id as string;

  const purchase = (accountId: string) =>
    request(app).post('/transactions/create').set(auth()).send({
      type: 'expense',
      title: 'Compra',
      amount: 5000,
      category: categoryId,
      date: '2026-09-10',
      accountId,
    });

  const markPaid = (accountId: string) =>
    request(app)
      .post(`/accounts/${accountId}/bill-payment`)
      .set(auth())
      .send({ dueDate: '2026-10-05' });

  const changeDays = (accountId: string) =>
    request(app).put(`/accounts/${accountId}`).set(auth()).send({ closingDay: 10, dueDay: 15 });

  // Mantém a trava, dispara a requisição e confere que ela só termina depois da liberação.
  const blockedWhileLocked = async (cardId: string, send: () => Promise<{ status: number }>) => {
    let finished = false;
    let pending: Promise<{ status: number }> = Promise.resolve({ status: 0 });
    await cardLockRepository.withLock(cardId, async () => {
      pending = send().then((res) => {
        finished = true;
        return res;
      });
      await wait(SETTLE_MS);
      expect(finished).toBe(false);
    });
    return pending;
  };

  beforeAll(async () => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name: 'Lock', email: `card-lock${Date.now()}@test.com`, password: 'password123' });
    token = res.body.data.accessToken;
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Lock ${Date.now()}` });
    categoryId = category.body.data.id;
    const [checking] = (await request(app).get('/accounts').set(auth())).body.data;
    userId = checking.userId;
  });

  it('holds a purchase while the card is locked', async () => {
    const cardId = await createCard('Cartão Compra');
    const res = await blockedWhileLocked(cardId, () => purchase(cardId));
    expect(res.status).toBe(201);
  });

  it('holds marking a bill as paid while the card is locked', async () => {
    const cardId = await createCard('Cartão Paga');
    const res = await blockedWhileLocked(cardId, () => markPaid(cardId));
    expect(res.status).toBe(200);
  });

  it('holds a billing days change while the card is locked', async () => {
    const cardId = await createCard('Cartão Dias');
    const res = await blockedWhileLocked(cardId, () => changeDays(cardId));
    expect(res.status).toBe(200);
  });

  it('bills a queued purchase with the days that changed ahead of it', async () => {
    const cardId = await createCard('Cartão Fila');
    let pending: ReturnType<typeof purchase> | undefined;
    await cardLockRepository.withLock(cardId, async () => {
      pending = purchase(cardId).then((res) => res) as ReturnType<typeof purchase>;
      await wait(SETTLE_MS);
      await accountRepository.update(cardId, userId, { closingDay: 10, dueDay: 15 });
    });
    const res = await pending!;
    expect(res.status).toBe(201);
    expect(res.body.data.billDueDate.slice(0, 10)).toBe('2026-10-15');
  });
});
