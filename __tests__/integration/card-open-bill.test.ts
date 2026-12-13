/**
 * Integration tests for the open card bill informed by the user
 */

import { eq } from 'drizzle-orm';
import request from 'supertest';
import { spDayString, spMidnight } from '@core/helpers/dates';
import { db } from '@infra/db';
import { financialPeriods } from '@infra/db/schema';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import { app } from '../../src/server';

const CLOSING_DAY = 25;
const DUE_DAY = 5;

type ListedAccount = { id: string; openBill: unknown };

describe('Card open bill', () => {
  let token: string;
  let userId: string;
  let checkingId: string;
  let cardId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const today = spMidnight(new Date());
  const dueDate = invoiceDueDate(today, CLOSING_DAY, DUE_DAY);

  const createCard = async (name: string) =>
    (
      await request(app)
        .post('/accounts')
        .set(auth())
        .send({ type: 'credit_card', name, closingDay: CLOSING_DAY, dueDay: DUE_DAY })
        .expect(201)
    ).body.data.id as string;

  const informOpenBill = (accountId: string, amount: number) =>
    request(app).put(`/accounts/${accountId}/open-bill`).set(auth()).send({ amount });

  const listAccounts = async () =>
    (await request(app).get('/accounts').set(auth()).expect(200)).body.data as ListedAccount[];

  const getFreeBalance = async () =>
    (await request(app).get('/overview/forecast').set(auth()).expect(200)).body.data.freeBalance;

  // Antes ou depois da janela do Saldo Livre, conforme o dia em que o teste roda.
  const openBillsTotal = async () => {
    const freeBalance = await getFreeBalance();
    return freeBalance.components.cardBills + freeBalance.committedAfter;
  };

  beforeAll(async () => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'Open bill',
        email: `open-bill${Date.now()}@test.com`,
        password: 'password123',
      });
    token = res.body.data.accessToken;
    const [checking] = (await request(app).get('/accounts').set(auth())).body.data;
    checkingId = checking.id;
    userId = checking.userId;
    cardId = await createCard('Cartão Aberto');
  });

  it('stores the informed amount and answers with the open bill due date', async () => {
    const res = await informOpenBill(cardId, 80000).expect(200);

    expect(res.body.data).toEqual({
      dueDate: dueDate.toISOString(),
      amount: 80000,
      informedAt: today.toISOString(),
    });
    const periods = await db
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.userId, userId));
    expect(
      periods.some(({ startDate, endDate }) => startDate <= dueDate && dueDate <= endDate)
    ).toBe(true);
  });

  it('deducts the informed amount from the free balance', async () => {
    expect(await openBillsTotal()).toBe(80000);
    expect((await getFreeBalance()).informedBills).toEqual({
      amount: 80000,
      informedAt: today.toISOString(),
    });
  });

  it('shows the open bill of cards only on GET /accounts', async () => {
    const accounts = await listAccounts();

    expect(accounts.find((account) => account.id === cardId)?.openBill).toEqual({
      dueDate: dueDate.toISOString(),
      amount: 80000,
      informedAt: today.toISOString(),
    });
    expect(accounts.find((account) => account.id === checkingId)?.openBill).toBeNull();
  });

  it('replaces the amount informed for the same due date', async () => {
    await informOpenBill(cardId, 50000).expect(200);

    expect(await openBillsTotal()).toBe(50000);
  });

  it('rejects an open bill on a checking account', async () => {
    const res = await informOpenBill(checkingId, 1000).expect(400);

    expect(JSON.stringify(res.body)).toContain('Só cartão tem fatura aberta');
  });

  it('drops the informed amount once the bill is paid', async () => {
    await request(app)
      .post(`/accounts/${cardId}/bill-payment`)
      .set(auth())
      .send({ dueDate: spDayString(dueDate) })
      .expect(200);

    expect(await openBillsTotal()).toBe(0);
    expect((await getFreeBalance()).informedBills).toBeNull();
  });

  it('ignores the informed amount of a removed card', async () => {
    const removedId = await createCard('Cartão Removido');
    await informOpenBill(removedId, 70000).expect(200);
    await request(app).delete(`/accounts/${removedId}`).set(auth()).expect(200);

    expect(await openBillsTotal()).toBe(0);
    expect((await getFreeBalance()).informedBills).toBeNull();
  });
});
