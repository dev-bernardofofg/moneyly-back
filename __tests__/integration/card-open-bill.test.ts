/**
 * Integration tests for the open card bill informed by the user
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
import {
  cardOpenBills,
  financialPeriods,
  recurringTransactions,
  transactions,
} from '@infra/db/schema';
import { closingDateOf, invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { nextDay } from '@modules/overview/helpers/free-balance-dates';
import { app } from '../../src/server';

const CLOSING_DAY = 25;
const DUE_DAY = 5;

type ListedAccount = { id: string; openBill: unknown };
type ListedBill = { accountId: string };

describe('Card open bill', () => {
  let token: string;
  let userId: string;
  let checkingId: string;
  let cardId: string;
  let categoryId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const today = spMidnight(new Date());
  const dueDate = invoiceDueDate(today, CLOSING_DAY, DUE_DAY);

  const createCard = async (name: string, dueDay = DUE_DAY, creditLimit?: number) =>
    (
      await request(app)
        .post('/accounts')
        .set(auth())
        .send({ type: 'credit_card', name, closingDay: CLOSING_DAY, dueDay, creditLimit })
        .expect(201)
    ).body.data.id as string;

  const informOpenBill = (accountId: string, amount: number) =>
    request(app).put(`/accounts/${accountId}/open-bill`).set(auth()).send({ amount });

  const listAccounts = async () =>
    (await request(app).get('/accounts').set(auth()).expect(200)).body.data as ListedAccount[];

  const getFreeBalance = async () =>
    (await request(app).get('/overview/forecast').set(auth()).expect(200)).body.data.freeBalance;

  // O próximo salário fecha a janela do Saldo Livre.
  const addSalary = (date: Date) =>
    db.insert(recurringTransactions).values({
      userId,
      categoryId,
      title: 'Salário',
      type: 'income',
      amount: 500000,
      frequency: 'monthly',
      dayOfMonth: spParts(date).day,
      nextExecution: date,
    });

  const openBillsTotal = async () => {
    const freeBalance = await getFreeBalance();
    return freeBalance.components.cardBills + freeBalance.committedAfter;
  };

  // Fatura do cartão no período em que a fatura aberta fecha.
  const getCardBill = async (accountId: string) => {
    const periods = await db
      .select()
      .from(financialPeriods)
      .where(eq(financialPeriods.userId, userId));
    const closing = closingDateOf(dueDate, CLOSING_DAY, DUE_DAY);
    const period = periods.find(
      ({ startDate, endDate }) => startDate <= closing && closing <= endDate
    );
    const res = await request(app)
      .get('/overview/card-bills')
      .set(auth())
      .query({ periodId: period!.id })
      .expect(200);
    return (res.body.data.bills as ListedBill[]).find((bill) => bill.accountId === accountId);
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
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Open bill ${Date.now()}` });
    categoryId = category.body.data.id;
    await addSalary(nextDay(dueDate));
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
    const closing = closingDateOf(dueDate, CLOSING_DAY, DUE_DAY);
    expect(
      periods.some(({ startDate, endDate }) => startDate <= closing && closing <= endDate)
    ).toBe(true);
  });

  it('reports the informed amount when the bill is due before the salary', async () => {
    const freeBalance = await getFreeBalance();

    expect(freeBalance.components.cardBills).toBe(80000);
    expect(freeBalance.committedAfter).toBe(0);
    expect(freeBalance.informedBills).toEqual({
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

  it('refuses a negative amount in the database', async () => {
    const negative = cardOpenBillRepository.upsert({
      userId,
      accountId: cardId,
      dueDate: spMidnight('2031-01-05'),
      amount: -1,
      informedAt: today,
    });

    await expect(negative).rejects.toMatchObject({
      cause: { code: '23514', constraint_name: 'card_open_bills_amount_check' },
    });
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

  describe('salary window and billing day changes', () => {
    const purchase = (accountId: string, amount: number, date = today) =>
      request(app)
        .post('/transactions/create')
        .set(auth())
        .send({
          type: 'expense',
          title: 'Compra',
          amount,
          category: categoryId,
          date: spDayString(date),
          accountId,
        })
        .expect(201);

    const updateCard = (accountId: string, changes: object) =>
      request(app).put(`/accounts/${accountId}`).set(auth()).send(changes).expect(200);

    const storedOpenBills = () =>
      db.select().from(cardOpenBills).where(eq(cardOpenBills.userId, userId));

    beforeEach(async () => {
      await db.delete(cardOpenBills).where(eq(cardOpenBills.userId, userId));
      await db.delete(recurringTransactions).where(eq(recurringTransactions.userId, userId));
      await db.delete(transactions).where(eq(transactions.userId, userId));
    });

    it('deducts the remaining installments without adding them on top of the informed amount', async () => {
      await addSalary(nextDay(dueDate));
      const accountId = await createCard('Cartão Parcelas', DUE_DAY, 500000);
      const { year, month } = spParts(dueDate);
      const previousDue = spMidnightOf(year, month - 1, DUE_DAY);
      const row = (externalId: string, type: 'income' | 'expense', title: string) => ({
        externalId,
        type,
        title,
        amount: 10000,
        date: previousDue.toISOString(),
        categoryId,
      });
      await request(app)
        .post('/transactions/import')
        .set(auth())
        .send({
          accountId,
          accountKey: 'nubank:fatura',
          through: today.toISOString(),
          billDueDate: previousDue.toISOString(),
          items: [
            row('nubank-pdf:installment', 'expense', 'Loja - Parcela 2/4'),
            row('nubank-pdf:refund', 'income', 'Estorno Outra - Parcela 1/6'),
            row('manual:installment', 'expense', 'Curso - Parcela 1/6'),
          ],
        })
        .expect(201);
      // Paga a fatura importada: sobram só as parcelas 3 e 4, em qualquer dia que o teste rode.
      await request(app)
        .post(`/accounts/${accountId}/bill-payment`)
        .set(auth())
        .send({ dueDate: spDayString(previousDue) })
        .expect(200);

      expect(await openBillsTotal()).toBe(20000);

      await informOpenBill(accountId, 80000).expect(200);

      expect(await openBillsTotal()).toBe(90000);
      // Parcela 3 na fatura aberta (dentro do informado) e parcela 4 na seguinte.
      expect(await getCardBill(accountId)).toMatchObject({
        total: 80000,
        projected: 10000,
        informed: { amount: 80000, informedAt: today.toISOString() },
        categories: [{ categoryId, amount: 10000 }],
        limit: { used: 90000 },
      });
    });

    it('does not project an installment that another file already posted in the open bill', async () => {
      await addSalary(nextDay(dueDate));
      const accountId = await createCard('Cartão Parcela OFX', DUE_DAY, 500000);
      const { year, month } = spParts(dueDate);
      const previousDue = spMidnightOf(year, month - 1, DUE_DAY);
      const item = (externalId: string, title: string, date: Date) => ({
        externalId,
        type: 'expense',
        title,
        amount: 10000,
        date: date.toISOString(),
        categoryId,
      });
      await request(app)
        .post('/transactions/import')
        .set(auth())
        .send({
          accountId,
          accountKey: 'nubank:fatura',
          through: today.toISOString(),
          billDueDate: previousDue.toISOString(),
          items: [item('nubank-pdf:posted-installment', 'Loja - Parcela 2/3', previousDue)],
        })
        .expect(201);
      await request(app)
        .post(`/accounts/${accountId}/bill-payment`)
        .set(auth())
        .send({ dueDate: spDayString(previousDue) })
        .expect(200);
      // OFX do cartão: a linha de hoje cai na fatura aberta, onde a parcela 3 era só previsão.
      await request(app)
        .post('/transactions/import')
        .set(auth())
        .send({
          accountId,
          accountKey: 'card:posted-installment',
          through: today.toISOString(),
          items: [item('card:posted-installment:f1', 'Loja - Parcela 3/3', today)],
        })
        .expect(201);

      expect(await openBillsTotal()).toBe(10000);
    });

    it('shows the informed amount on the card bills of the closing period', async () => {
      const accountId = await createCard('Cartão Limite', DUE_DAY, 500000);
      await informOpenBill(accountId, 80000).expect(200);
      // No período atual a anterior, ainda por vencer e sem valor, viria antes da informada.
      const { year, month } = spParts(dueDate);
      await request(app)
        .post(`/accounts/${accountId}/bill-payment`)
        .set(auth())
        .send({ dueDate: spDayString(spMidnightOf(year, month - 1, DUE_DAY)) })
        .expect(200);

      expect(await getCardBill(accountId)).toMatchObject({
        total: 80000,
        projected: 0,
        informed: { amount: 80000, informedAt: today.toISOString() },
        categories: [],
        limit: { total: 500000, used: 80000, available: 420000 },
      });
    });

    // Datas fixas e passadas: a fatura de 05/10 já fechou em 25/09, em qualquer dia que o teste rode.
    it('does not mark the informed bill paid with a partial payment', async () => {
      const accountId = await createCard('Cartão Antecipado');
      await cardOpenBillRepository.upsert({
        userId,
        accountId,
        dueDate: spMidnight('2026-10-05'),
        amount: 80000,
        informedAt: spMidnight('2026-09-20'),
      });
      const importPayment = async (externalId: string, amount: number) =>
        (
          await request(app)
            .post('/transactions/import')
            .set(auth())
            .send({
              accountId,
              accountKey: 'ofx:unknown',
              through: spMidnight('2026-10-03').toISOString(),
              items: [],
              billPayments: [
                {
                  externalId,
                  type: 'income',
                  amount,
                  date: spMidnight('2026-10-03').toISOString(),
                },
              ],
            })
            .expect(201)
        ).body.data.billsPaid as number;

      expect(await importPayment('partial', 30000)).toBe(0);
      expect(await storedOpenBills()).toEqual([expect.objectContaining({ amount: 80000 })]);
      expect(await importPayment('full', 80000)).toBe(1);
    });

    // Cartão nunca importado: sem o piso no dia do informe, a recorrência já cobrada fica de fora.
    it('adds a card recurrence charged after the inform day but before today', async () => {
      await addSalary(nextDay(dueDate));
      const { year, month, day } = spParts(today);
      const chargedAt = spMidnightPlusDays(year, month, day, -2);
      const charged = spParts(chargedAt);
      const informedAt = spMidnightPlusDays(year, month, day, -4);
      const recurrence = (accountId: string) =>
        db.insert(recurringTransactions).values({
          userId,
          categoryId,
          accountId,
          title: 'Assinatura',
          type: 'expense',
          amount: 1500,
          frequency: 'monthly',
          dayOfMonth: charged.day,
          startDate: chargedAt,
          // Já executada pelo cron: a próxima fica no mês seguinte e não conta parcela.
          totalInstallments: 1,
          executedInstallments: 1,
          nextExecution: spMidnightOf(charged.year, charged.month + 1, charged.day),
        });
      const informedCard = await createCard('Cartão Recorrência Informado');
      const plainCard = await createCard('Cartão Recorrência Sem Informe');
      await recurrence(informedCard);
      await recurrence(plainCard);
      await purchase(informedCard, 30000, chargedAt);
      await db.insert(cardOpenBills).values({
        userId,
        accountId: informedCard,
        dueDate: invoiceDueDate(chargedAt, CLOSING_DAY, DUE_DAY),
        amount: 80000,
        informedAt,
      });

      const freeBalance = await getFreeBalance();

      // Informado (acima da compra importada de 30000) mais a recorrência de depois do informe.
      // O cartão sem informe não recebe cobrança passada.
      expect(freeBalance.components.cardBills + freeBalance.committedAfter).toBe(81500);
      expect(freeBalance.informedBills).toEqual({
        amount: 80000,
        informedAt: informedAt.toISOString(),
      });
    });

    it('commits without reporting an informed bill due after the salary', async () => {
      await addSalary(nextDay(today));
      await informOpenBill(await createCard('Cartão Depois'), 80000).expect(200);

      const freeBalance = await getFreeBalance();

      expect(freeBalance.components.cardBills).toBe(0);
      expect(freeBalance.committedAfter).toBe(80000);
      expect(freeBalance.informedBills).toBeNull();
    });

    it.each([10, 22])(
      'moves the informed bill to due day %i instead of counting it twice',
      async (newDueDay) => {
        const movedId = await createCard(`Cartão Vencimento ${newDueDay}`);
        await purchase(movedId, 30000);
        await informOpenBill(movedId, 80000).expect(200);

        await updateCard(movedId, { dueDay: newDueDay });

        expect(await openBillsTotal()).toBe(80000);
        expect(await storedOpenBills()).toEqual([
          expect.objectContaining({
            dueDate: invoiceDueDate(today, CLOSING_DAY, newDueDay),
            amount: 80000,
            informedAt: today,
          }),
        ]);
      }
    );

    it('keeps the informed bill on its cycle when only the closing day changes', async () => {
      const accountId = await createCard('Cartão Fechamento');
      await db.insert(cardOpenBills).values({
        userId,
        accountId,
        dueDate: spMidnight('2030-02-05'),
        amount: 80000,
        informedAt: spMidnight('2030-01-10'),
      });

      // Fechava em janeiro e segue fechando em janeiro, como as compras gravadas nessa fatura.
      await updateCard(accountId, { closingDay: 5 });

      expect(await storedOpenBills()).toEqual([
        expect.objectContaining({ dueDate: spMidnight('2030-02-05') }),
      ]);
    });

    it('drops the informed amount of a paid bill when the billing days change', async () => {
      const accountId = await createCard('Cartão Pago');
      await informOpenBill(accountId, 80000).expect(200);
      await request(app)
        .post(`/accounts/${accountId}/bill-payment`)
        .set(auth())
        .send({ dueDate: spDayString(dueDate) })
        .expect(200);

      await updateCard(accountId, { dueDay: 15 });

      expect(await storedOpenBills()).toEqual([]);
    });

    it('keeps each informed bill in its closing month when the due day crosses it', async () => {
      const accountId = await createCard('Cartão Fim do Mês', 31);
      const movedDues = [spMidnight('2030-02-15'), spMidnight('2030-03-15')];
      // Uma fechou em 25/01 e a outra em 25/02: com vencimento 15, cada uma vence no mês seguinte.
      await db.insert(cardOpenBills).values([
        {
          userId,
          accountId,
          dueDate: spMidnight('2030-02-28'),
          amount: 20000,
          informedAt: spMidnight('2030-02-10'),
        },
        {
          userId,
          accountId,
          dueDate: spMidnight('2030-01-31'),
          amount: 10000,
          informedAt: spMidnight('2030-01-27'),
        },
      ]);

      await updateCard(accountId, { dueDay: 15 });

      const stored = await storedOpenBills();
      expect(stored).toHaveLength(2);
      expect(stored).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ dueDate: movedDues[0], amount: 10000 }),
          expect.objectContaining({ dueDate: movedDues[1], amount: 20000 }),
        ])
      );
      const periods = await db
        .select()
        .from(financialPeriods)
        .where(eq(financialPeriods.userId, userId));
      for (const due of movedDues) {
        const closing = closingDateOf(due, CLOSING_DAY, 15);
        expect(
          periods.some(({ startDate, endDate }) => startDate <= closing && closing <= endDate)
        ).toBe(true);
      }
    });
  });
});
