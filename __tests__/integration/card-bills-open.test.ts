/**
 * Integration tests for the open card bills of GET /overview/card-bills
 */

import { eq } from 'drizzle-orm';
import request from 'supertest';
import {
  spDayString,
  spMidnight,
  spMidnightOf,
  spMidnightPlusDays,
  spParts,
} from '@core/helpers/dates';
import { db } from '@infra/db';
import { financialPeriods } from '@infra/db/schema';
import { closingDateOf, dueDateInPeriod } from '@modules/account/helpers/billing-date';
import { app } from '../../src/server';

const CLOSING_DAY = 25;
const DUE_DAY = 5;

type Bill = { accountId: string; dueDate?: string };
type Auth = { Authorization: string };

describe('Open card bills', () => {
  const today = spMidnight(new Date());
  let sequence = 0;

  const signUp = async (name: string) => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name, email: `${name}${Date.now()}@test.com`, password: 'password123' });
    const token = res.body.data.accessToken as string;
    const auth = { Authorization: `Bearer ${token}` };
    const [checking] = (await request(app).get('/accounts').set(auth)).body.data;
    // Vencida só fica aberta enquanto o extrato não a alcança: saldo de um ano atrás deixa todas abertas.
    await setCoverage(auth, checking.id, -400);
    return { auth, userId: checking.userId as string, checkingId: checking.id as string };
  };

  const setCoverage = (auth: Auth, checkingId: string, daysFromToday: number) => {
    const { year, month, day } = spParts(today);
    return request(app)
      .put(`/accounts/${checkingId}`)
      .set(auth)
      .send({
        openingBalance: 0,
        openingBalanceDate: spDayString(spMidnightPlusDays(year, month, day, daysFromToday)),
      })
      .expect(200);
  };

  const createCategory = async (auth: Auth, name: string) =>
    (
      await request(app)
        .post('/categories/create')
        .set(auth)
        .send({ name: `${name} ${Date.now()}` })
        .expect(200)
    ).body.data.id as string;

  const createCard = async (auth: Auth, name: string) =>
    (
      await request(app)
        .post('/accounts')
        .set(auth)
        .send({ type: 'credit_card', name, closingDay: CLOSING_DAY, dueDay: DUE_DAY })
        .expect(201)
    ).body.data.id as string;

  const getBills = async (auth: Auth, periodId?: string) =>
    (await request(app).get('/overview/card-bills').set(auth).query({ periodId }).expect(200)).body
      .data;

  const billOf = async (auth: Auth, accountId: string, periodId?: string) =>
    ((await getBills(auth, periodId)).bills as Bill[]).find((bill) => bill.accountId === accountId);

  const periodsOf = (userId: string) =>
    db.select().from(financialPeriods).where(eq(financialPeriods.userId, userId));

  // Vencimento do cartão dentro do período atual e os vizinhos.
  const dueDates = async (auth: Auth, userId: string) => {
    const { periodId } = await getBills(auth);
    const period = (await periodsOf(userId)).find(({ id }) => id === periodId)!;
    const current = dueDateInPeriod(DUE_DAY, period.startDate, period.endDate)!;
    const { year, month } = spParts(current);
    return {
      current,
      next: spMidnightOf(year, month + 1, DUE_DAY),
      previous: spMidnightOf(year, month - 1, DUE_DAY),
    };
  };

  const addToBill = (
    auth: Auth,
    accountId: string,
    due: Date,
    amount: number,
    categoryId: string
  ) => {
    sequence++;
    return request(app)
      .post('/transactions/import')
      .set(auth)
      .send({
        accountId,
        accountKey: 'nubank:fatura',
        through: today.toISOString(),
        billDueDate: due.toISOString(),
        items: [
          {
            externalId: `nubank-pdf:open-bills:${sequence}`,
            type: 'expense',
            title: `Compra ${sequence}`,
            amount,
            date: due.toISOString(),
            categoryId,
          },
        ],
      })
      .expect(201);
  };

  const markPaid = (auth: Auth, accountId: string, due: Date) =>
    request(app)
      .post(`/accounts/${accountId}/bill-payment`)
      .set(auth)
      .send({ dueDate: spDayString(due) })
      .expect(200);

  describe('one card', () => {
    let auth: Auth;
    let userId: string;
    let categoryId: string;
    let cardId: string;
    let due: { current: Date; next: Date; previous: Date };

    beforeAll(async () => {
      ({ auth, userId } = await signUp('open-bills'));
      categoryId = await createCategory(auth, 'Open bills');
      cardId = await createCard(auth, 'Cartão Aberto');
      due = await dueDates(auth, userId);
    });

    it('shows a card with no entries with nothing to pay', async () => {
      expect(await billOf(auth, cardId)).toMatchObject({
        total: 0,
        payment: null,
        lastPaid: null,
        categories: [],
      });
    });

    it('shows the bill of the current period while it is not paid', async () => {
      await addToBill(auth, cardId, due.current, 10000, categoryId);

      expect((await getBills(auth)).mode).toBe('open');
      expect(await billOf(auth, cardId)).toMatchObject({
        dueDate: due.current.toISOString(),
        total: 10000,
        payment: null,
        lastPaid: null,
      });
    });

    it('moves to the next bill once the bill of the period is paid', async () => {
      await markPaid(auth, cardId, due.current);

      expect(await billOf(auth, cardId)).toMatchObject({
        dueDate: due.next.toISOString(),
        total: 0,
        payment: null,
        lastPaid: {
          dueDate: due.current.toISOString(),
          total: 10000,
          payment: { source: 'manual' },
        },
      });
    });

    it('brings the bill back when the payment is undone', async () => {
      await request(app)
        .delete(`/accounts/${cardId}/bill-payment/${spDayString(due.current)}`)
        .set(auth)
        .expect(200);

      expect(await billOf(auth, cardId)).toMatchObject({
        dueDate: due.current.toISOString(),
        total: 10000,
        lastPaid: null,
      });
    });

    it('keeps the bill that closed in a past period', async () => {
      await addToBill(auth, cardId, due.previous, 5000, categoryId);
      await markPaid(auth, cardId, due.previous);
      const closing = closingDateOf(due.previous, CLOSING_DAY, DUE_DAY);
      const past = (await periodsOf(userId)).find(
        ({ startDate, endDate }) => startDate <= closing && closing <= endDate
      )!;

      expect((await getBills(auth, past.id)).mode).toBe('period');
      expect(await billOf(auth, cardId, past.id)).toMatchObject({
        dueDate: due.previous.toISOString(),
        total: 5000,
        payment: { source: 'manual' },
        lastPaid: null,
      });
    });
  });

  it('sums bills shown from different periods, each with its own categories', async () => {
    const { auth, userId } = await signUp('open-bills-two');
    const [paidCategory, nextCategory, pendingCategory] = await Promise.all(
      ['Paga', 'Seguinte', 'Pendente'].map((name) => createCategory(auth, name))
    );
    const movedCard = await createCard(auth, 'Cartão Adiantado');
    const pendingCard = await createCard(auth, 'Cartão Pendente');
    const due = await dueDates(auth, userId);

    await addToBill(auth, movedCard, due.current, 10000, paidCategory!);
    await markPaid(auth, movedCard, due.current);
    await addToBill(auth, movedCard, due.next, 4000, nextCategory!);
    await addToBill(auth, pendingCard, due.current, 7000, pendingCategory!);

    const data = await getBills(auth);
    const bills = data.bills as Bill[];

    expect(bills.find(({ accountId }) => accountId === movedCard)).toMatchObject({
      dueDate: due.next.toISOString(),
      total: 4000,
      categories: [{ categoryId: nextCategory, amount: 4000 }],
    });
    expect(bills.find(({ accountId }) => accountId === pendingCard)).toMatchObject({
      dueDate: due.current.toISOString(),
      total: 7000,
      categories: [{ categoryId: pendingCategory, amount: 7000 }],
    });
    expect(data.total).toBe(11000);
  });

  describe('bill of the previous period', () => {
    let auth: Auth;
    let cardId: string;
    let checkingId: string;
    let due: { current: Date; next: Date; previous: Date };

    const unmarkPaid = (date: Date) =>
      request(app)
        .delete(`/accounts/${cardId}/bill-payment/${spDayString(date)}`)
        .set(auth)
        .expect(200);

    beforeAll(async () => {
      let userId: string;
      ({ auth, userId, checkingId } = await signUp('open-bills-previous'));
      const categoryId = await createCategory(auth, 'Anterior');
      cardId = await createCard(auth, 'Cartão Anterior');
      due = await dueDates(auth, userId);
      await addToBill(auth, cardId, due.previous, 5000, categoryId);
      await markPaid(auth, cardId, due.previous);
      await addToBill(auth, cardId, due.current, 10000, categoryId);
    });

    it('offers to undo the paid bill right before the one shown', async () => {
      expect(await billOf(auth, cardId)).toMatchObject({
        dueDate: due.current.toISOString(),
        total: 10000,
        lastPaid: { dueDate: due.previous.toISOString(), total: 5000 },
      });
    });

    it('brings that bill back when its payment is undone', async () => {
      await unmarkPaid(due.previous);

      expect(await billOf(auth, cardId)).toMatchObject({
        dueDate: due.previous.toISOString(),
        total: 5000,
        payment: null,
      });
    });

    it('drops the overdue bill once the checking statement covers its due date', async () => {
      await setCoverage(auth, checkingId, 0);
      try {
        const bill = await billOf(auth, cardId);

        expect(bill?.dueDate).toBeTruthy();
        expect(bill?.dueDate).not.toBe(due.previous.toISOString());
      } finally {
        await setCoverage(auth, checkingId, -400);
      }
    });

    it('returns to the bill of the period once it is paid again', async () => {
      await markPaid(auth, cardId, due.previous);

      expect(await billOf(auth, cardId)).toMatchObject({
        dueDate: due.current.toISOString(),
        lastPaid: { dueDate: due.previous.toISOString() },
      });
    });
  });
});
