/**
 * Integration tests for GET /overview/card-bills/history
 */

import request from 'supertest';
import { spDayString, spMidnight, spMidnightOf, spParts } from '@core/helpers/dates';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { app } from '../../src/server';

const CLOSING_DAY = 25;
const DUE_DAY = 5;

type Auth = { Authorization: string };

describe('Card bill history', () => {
  const today = spMidnight(new Date());
  const openDue = invoiceDueDate(today, CLOSING_DAY, DUE_DAY);
  const { year, month } = spParts(openDue);
  const previousDue = spMidnightOf(year, month - 1, DUE_DAY);
  const nextDue = spMidnightOf(year, month + 1, DUE_DAY);

  let auth: Auth;
  let categoryId: string;
  let categoryName: string;
  let checkingId: string;

  const signUp = async (name: string) => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name, email: `${name}${Date.now()}@test.com`, password: 'password123' });
    return { Authorization: `Bearer ${res.body.data.accessToken as string}` };
  };

  const createCard = async (
    owner: Auth,
    name: string,
    closingDay = CLOSING_DAY,
    dueDay = DUE_DAY
  ) =>
    (
      await request(app)
        .post('/accounts')
        .set(owner)
        .send({ type: 'credit_card', name, closingDay, dueDay })
        .expect(201)
    ).body.data.id as string;

  const history = (owner: Auth, accountId?: string) =>
    request(app).get('/overview/card-bills/history').set(owner).query({ accountId });

  beforeAll(async () => {
    auth = await signUp('bill-history');
    const [checking] = (await request(app).get('/accounts').set(auth)).body.data;
    checkingId = checking.id;
    const category = await request(app)
      .post('/categories/create')
      .set(auth)
      .send({ name: `Histórico ${Date.now()}` });
    categoryId = category.body.data.id;
    categoryName = category.body.data.name;
  });

  it('shows only the open bill of a card with no entries', async () => {
    const cardId = await createCard(auth, 'Cartão Vazio');

    const res = await history(auth, cardId).expect(200);

    expect(res.body.data).toEqual({
      accountId: cardId,
      bills: [
        {
          dueDate: openDue.toISOString(),
          status: 'open',
          total: 0,
          installments: 0,
          other: 0,
          informed: null,
          payment: null,
          projected: 0,
          categories: [],
        },
      ],
      installmentItems: [],
    });
  });

  it('lays out the paid bill, the open one and the installments still to come', async () => {
    const cardId = await createCard(auth, 'Cartão Parcelado');
    const other = (
      await request(app)
        .post('/categories/create')
        .set(auth)
        .send({ name: `Farmácia ${Date.now()}` })
        .expect(200)
    ).body.data as { id: string; name: string };
    await request(app)
      .post('/transactions/import')
      .set(auth)
      .send({
        accountId: cardId,
        accountKey: 'nubank:fatura',
        through: today.toISOString(),
        billDueDate: previousDue.toISOString(),
        items: [
          {
            externalId: 'nubank-pdf:history:installment',
            type: 'expense',
            title: 'Loja - Parcela 1/3',
            amount: 10000,
            date: previousDue.toISOString(),
            categoryId,
          },
          {
            externalId: 'nubank-pdf:history:purchase',
            type: 'expense',
            title: 'Padaria',
            amount: 2500,
            date: previousDue.toISOString(),
            categoryId,
          },
          {
            externalId: 'nubank-pdf:history:pharmacy',
            type: 'expense',
            title: 'Remédio',
            amount: 4000,
            date: today.toISOString(),
            categoryId: other.id,
          },
          {
            externalId: 'nubank-pdf:history:refund',
            type: 'income',
            title: 'Estorno do remédio',
            amount: 1000,
            date: today.toISOString(),
            categoryId: other.id,
          },
        ],
      })
      .expect(201);
    await request(app)
      .post(`/accounts/${cardId}/bill-payment`)
      .set(auth)
      .send({ dueDate: spDayString(previousDue) })
      .expect(200);

    const { bills, installmentItems } = (await history(auth, cardId).expect(200)).body.data;

    expect(bills).toMatchObject([
      {
        dueDate: previousDue.toISOString(),
        status: 'closed',
        total: 15500,
        installments: 10000,
        other: 5500,
        projected: 0,
        payment: { source: 'manual' },
      },
      { dueDate: openDue.toISOString(), status: 'open', total: 10000, installments: 10000 },
      { dueDate: nextDue.toISOString(), status: 'projected', total: 10000, installments: 10000 },
    ]);
    // Duas compras na primeira categoria; na outra, a compra menos o estorno.
    expect(bills[0].categories).toEqual([
      { categoryId, name: categoryName, amount: 12500 },
      { categoryId: other.id, name: other.name, amount: 3000 },
    ]);
    const shown = bills as {
      total: number;
      informed: number | null;
      categories: { amount: number }[];
    }[];
    for (const bill of shown.filter(({ informed }) => informed === null)) {
      expect(bill.categories.reduce((sum, { amount }) => sum + amount, 0)).toBe(bill.total);
    }
    expect(installmentItems).toEqual([
      {
        title: 'Loja',
        amount: 10000,
        count: 3,
        remaining: 20000,
        installments: [
          { number: 1, dueDate: previousDue.toISOString(), projected: false, amount: 10000 },
          { number: 2, dueDate: openDue.toISOString(), projected: true, amount: 10000 },
          { number: 3, dueDate: nextDue.toISOString(), projected: true, amount: 10000 },
        ],
      },
    ]);
  });

  it('shows the open bill with the same total as the dashboard', async () => {
    // O dashboard abre no primeiro vencimento de hoje em diante, e o valor informado vai para a
    // fatura que recebe uma compra de hoje. Os dois só coincidem com o fechamento depois de hoje e
    // o vencimento logo a seguir; nos dias 30 e 31 não cabem dois dias depois, então ambos ficam antes.
    const { day } = spParts(today);
    const closingDay = day <= 29 ? day + 1 : day - 2;
    const cardId = await createCard(auth, 'Cartão Coerente', closingDay, closingDay + 1);
    await request(app).put(`/accounts/${cardId}/open-bill`).set(auth).send({ amount: 80000 });

    const { bills } = (await history(auth, cardId).expect(200)).body.data;
    const dashboard = (await request(app).get('/overview/card-bills').set(auth).expect(200)).body
      .data.bills as { accountId: string; dueDate: string; total: number }[];
    const shown = dashboard.find((bill) => bill.accountId === cardId)!;

    expect(shown.total).toBe(80000);
    expect(
      (bills as { dueDate: string; total: number }[]).find((bill) => bill.dueDate === shown.dueDate)
    ).toMatchObject({ total: 80000, informed: 80000 });
  });

  it('keeps the owed bill that only has an informed amount', async () => {
    // Fechamento hoje e vencimento na véspera do dia: a fatura fechada vence daqui a um mês e a
    // que recebe compras é a seguinte. No dia 1, vence no dia 28 do próprio mês.
    const { day } = spParts(today);
    const dueDay = day === 1 ? 28 : day - 1;
    const card = (
      await request(app)
        .post('/accounts')
        .set(auth)
        .send({ type: 'credit_card', name: 'Cartão Informado', closingDay: day, dueDay })
        .expect(201)
    ).body.data as { id: string; userId: string };
    const open = spParts(invoiceDueDate(today, day, dueDay));
    const owedDue = spMidnightOf(open.year, open.month - 1, dueDay);
    // A API só informa a fatura que ainda recebe compras: a fechada vai direto ao banco.
    await cardOpenBillRepository.upsert({
      userId: card.userId,
      accountId: card.id,
      dueDate: owedDue,
      amount: 49446,
      informedAt: today,
    });

    const dashboard = (await request(app).get('/overview/card-bills').set(auth).expect(200)).body
      .data.bills as { accountId: string; dueDate: string; total: number }[];
    const shown = dashboard.find((bill) => bill.accountId === card.id)!;
    const bills = (await history(auth, card.id).expect(200)).body.data.bills as {
      dueDate: string;
      total: number;
    }[];

    expect(shown).toMatchObject({ dueDate: owedDue.toISOString(), total: 49446 });
    expect(bills.find((bill) => bill.dueDate === shown.dueDate)).toMatchObject({ total: 49446 });
  });

  it('refuses an account that is not a card', async () => {
    await history(auth, checkingId).expect(400);
  });

  it('does not find the card of another user', async () => {
    const cardId = await createCard(auth, 'Cartão Alheio');
    const stranger = await signUp('bill-history-stranger');

    await history(stranger, cardId).expect(404);
  });

  it('requires a valid accountId', async () => {
    await history(auth).expect(400);
    await history(auth, 'not-a-uuid').expect(400);
  });

  it('requires authentication', async () => {
    await request(app).get('/overview/card-bills/history').expect(401);
  });
});
