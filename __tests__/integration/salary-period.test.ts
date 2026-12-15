/**
 * Integration tests for a salary counted in the period of the occurrence it pays
 */

import { eq } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import { financialPeriods, transactions } from '@infra/db/schema';
import { spDayString, spMidnight, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { app } from '../../src/server';

type Auth = { Authorization: string };

// Período de 5 a 5 e salário no dia 6: o Pix do dia 4 cai antes da virada.
const PAID_ON = '2026-10-04T03:00:00.000Z';
const OWN_PERIOD = '2026-09-05';
const SALARY_PERIOD = '2026-10-05';

describe('Salary period', () => {
  let auth: Auth;
  let userId: string;
  let categoryId: string;
  let checkingId: string;
  let salaryId: string;
  let sequence = 0;

  const signUp = async (name: string) => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name, email: `${name}${Date.now()}@test.com`, password: 'password123' });
    return { Authorization: `Bearer ${res.body.data.accessToken as string}` };
  };

  const createRecurrence = async (owner: Auth, type: 'income' | 'expense', category: string) =>
    (
      await request(app)
        .post('/recurring-transactions')
        .set(owner)
        .send({
          type,
          title: type === 'income' ? 'Salário' : 'Aluguel',
          amount: 600000,
          categoryId: category,
          frequency: 'monthly',
          dayOfMonth: 6,
          startDate: '2026-11-16T03:00:00.000Z',
        })
        .expect(201)
    ).body.data.id as string;

  const importIncome = async (recurringTransactionId?: string, type = 'income') => {
    sequence++;
    const externalId = `0001:salary:${sequence}`;
    const res = await request(app)
      .post('/transactions/import')
      .set(auth)
      .send({
        accountId: checkingId,
        accountKey: '0001:salary',
        through: PAID_ON,
        items: [
          {
            externalId,
            type,
            title: `Pix ${sequence}`,
            amount: 944000,
            date: PAID_ON,
            categoryId,
            recurringTransactionId,
          },
        ],
      });
    return { res, externalId };
  };

  const stored = async (externalId: string) => {
    const [row] = await db
      .select({
        id: transactions.id,
        date: transactions.date,
        recurringTransactionId: transactions.recurringTransactionId,
        periodStart: financialPeriods.startDate,
      })
      .from(transactions)
      .innerJoin(financialPeriods, eq(transactions.periodId, financialPeriods.id))
      .where(eq(transactions.externalId, externalId));
    return { ...row!, periodStart: spDayString(row!.periodStart) };
  };

  const update = (id: string, body: object) =>
    request(app).put(`/transactions/${id}`).set(auth).send(body);

  beforeAll(async () => {
    auth = await signUp('salary-period');
    await request(app)
      .put('/user/financial-period')
      .set(auth)
      .send({ financialDayStart: 5, financialDayEnd: 5 })
      .expect(200);
    const [checking] = (await request(app).get('/accounts').set(auth)).body.data;
    checkingId = checking.id;
    userId = checking.userId;
    const category = await request(app)
      .post('/categories/create')
      .set(auth)
      .send({ name: `Renda ${Date.now()}` });
    categoryId = category.body.data.id;
    salaryId = await createRecurrence(auth, 'income', categoryId);
  });

  it('keeps an income with no link in the period of its own date', async () => {
    const { res, externalId } = await importIncome();

    expect(res.status).toBe(201);
    expect(await stored(externalId)).toMatchObject({
      periodStart: OWN_PERIOD,
      recurringTransactionId: null,
    });
  });

  it('counts an imported salary in the period of the occurrence it pays', async () => {
    const { res, externalId } = await importIncome(salaryId);

    expect(res.status).toBe(201);
    const row = await stored(externalId);
    expect(row).toMatchObject({ periodStart: SALARY_PERIOD, recurringTransactionId: salaryId });
    expect(row.date.toISOString()).toBe(PAID_ON);
  });

  it('moves an income when it is marked as the salary and back when unmarked', async () => {
    const { externalId } = await importIncome();
    const { id } = await stored(externalId);

    await update(id, { recurringTransactionId: salaryId }).expect(200);
    expect(await stored(externalId)).toMatchObject({ periodStart: SALARY_PERIOD });

    await update(id, { recurringTransactionId: null }).expect(200);
    expect(await stored(externalId)).toMatchObject({
      periodStart: OWN_PERIOD,
      recurringTransactionId: null,
    });
  });

  it('keeps the salary in its period when something else is edited', async () => {
    const { externalId } = await importIncome(salaryId);
    const { id } = await stored(externalId);

    await update(id, { title: 'Salário de outubro' }).expect(200);
    await update(id, { date: '2026-10-03T03:00:00.000Z' }).expect(200);

    expect(await stored(externalId)).toMatchObject({
      periodStart: SALARY_PERIOD,
      recurringTransactionId: salaryId,
    });
  });

  it('follows the own date when the salary is too far from any occurrence', async () => {
    const { externalId } = await importIncome(salaryId);
    const { id } = await stored(externalId);

    await update(id, { date: '2026-09-20T03:00:00.000Z' }).expect(200);

    expect(await stored(externalId)).toMatchObject({ periodStart: OWN_PERIOD });
  });

  it('refuses a link that is not an income recurrence of the user', async () => {
    const expenseId = await createRecurrence(auth, 'expense', categoryId);
    const stranger = await signUp('salary-stranger');
    const strangerCategory = await request(app)
      .post('/categories/create')
      .set(stranger)
      .send({ name: `Renda ${Date.now()}` });
    const foreignId = await createRecurrence(stranger, 'income', strangerCategory.body.data.id);
    const unknownId = '11111111-1111-4111-8111-111111111111';
    const before = (await db.select().from(transactions).where(eq(transactions.userId, userId)))
      .length;

    for (const id of [expenseId, foreignId, unknownId]) {
      expect((await importIncome(id)).res.status).toBe(400);
    }

    const after = (await db.select().from(transactions).where(eq(transactions.userId, userId)))
      .length;
    expect(after).toBe(before);
  });

  it('refuses to mark an expense as the salary', async () => {
    expect((await importIncome(salaryId, 'expense')).res.status).toBe(400);

    const { externalId } = await importIncome(undefined, 'expense');
    const { id } = await stored(externalId);
    await update(id, { recurringTransactionId: salaryId }).expect(400);
  });

  it('clears the link of a salary that is turned into an expense', async () => {
    const { externalId } = await importIncome(salaryId);
    const { id } = await stored(externalId);

    await update(id, { type: 'expense' }).expect(200);

    expect(await stored(externalId)).toMatchObject({
      periodStart: OWN_PERIOD,
      recurringTransactionId: null,
    });
  });

  it('keeps the period of a salary whose recurrence was removed when nothing changes', async () => {
    const bonusId = await createRecurrence(auth, 'income', categoryId);
    const { externalId } = await importIncome(bonusId);
    const { id } = await stored(externalId);
    await request(app).delete(`/recurring-transactions/${bonusId}`).set(auth).expect(200);

    await update(id, { title: 'Bônus', date: PAID_ON }).expect(200);

    expect(await stored(externalId)).toMatchObject({ periodStart: SALARY_PERIOD });
  });

  it('refuses a link to a recurrence that is not monthly', async () => {
    const weekly = await request(app)
      .post('/recurring-transactions')
      .set(auth)
      .send({
        type: 'income',
        title: 'Freela',
        amount: 100000,
        categoryId,
        frequency: 'weekly',
        dayOfWeek: 1,
        startDate: '2026-11-16T03:00:00.000Z',
      })
      .expect(201);

    expect((await importIncome(weekly.body.data.id)).res.status).toBe(400);
  });

  it('refuses a salary on an account that is not a checking account', async () => {
    const card = await request(app)
      .post('/accounts')
      .set(auth)
      .send({ type: 'credit_card', name: 'Cartão Salário', closingDay: 25, dueDay: 5 })
      .expect(201);

    const res = await request(app)
      .post('/transactions/import')
      .set(auth)
      .send({
        accountId: card.body.data.id,
        accountKey: '0001:salary-card',
        through: PAID_ON,
        items: [
          {
            externalId: '0001:salary-card:1',
            type: 'income',
            title: 'Estorno',
            amount: 944000,
            date: PAID_ON,
            categoryId,
            recurringTransactionId: salaryId,
          },
        ],
      });

    expect(res.status).toBe(400);
  });

  it('refuses to link or move a salary to an account that is not a checking account', async () => {
    const card = await request(app)
      .post('/accounts')
      .set(auth)
      .send({ type: 'credit_card', name: 'Cartão Edição', closingDay: 25, dueDay: 5 })
      .expect(201);
    const cardId = card.body.data.id as string;

    const { externalId } = await importIncome(salaryId);
    const { id } = await stored(externalId);
    await update(id, { accountId: cardId }).expect(400);
    expect(await stored(externalId)).toMatchObject({ recurringTransactionId: salaryId });

    const onCard = await request(app)
      .post('/transactions/create')
      .set(auth)
      .send({
        type: 'income',
        title: 'Estorno',
        amount: 1000,
        category: categoryId,
        accountId: cardId,
        date: '2026-10-04',
      })
      .expect(201);
    await update(onCard.body.data.id, { recurringTransactionId: salaryId }).expect(400);

    const loose = await importIncome();
    const looseId = (await stored(loose.externalId)).id;
    await update(looseId, { accountId: cardId, recurringTransactionId: salaryId }).expect(400);
    await update(looseId, { accountId: cardId }).expect(200);
  });

  it('does not give the suggestion to a line that will not become a transaction', async () => {
    await request(app)
      .post('/transactions/create')
      .set(auth)
      .send({
        type: 'income',
        title: 'Venda do carro',
        amount: 1200000,
        category: categoryId,
        accountId: checkingId,
        date: '2026-07-04',
      })
      .expect(201);
    const line = (fitId: string, amount: string, memo: string) =>
      `<STMTTRN>\n<TRNTYPE>OTHER\n<DTPOSTED>20260704\n<TRNAMT>${amount}\n<FITID>${fitId}\n<MEMO>${memo}`;
    const ofx = `
OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKACCTFROM><BANKID>0001<ACCTID>salary-duplicate</BANKACCTFROM>
<BANKTRANLIST>
${line('d1', '12000.00', 'Venda do carro')}
${line('d2', '9440.00', 'Pix recebido')}
</BANKTRANLIST>
</OFX>`;

    const res = await request(app)
      .post('/transactions/import/preview')
      .set(auth)
      .send({ file: Buffer.from(ofx, 'utf8').toString('base64url'), accountId: checkingId })
      .expect(200);

    expect(res.body.data.items).toMatchObject([
      { amount: 1200000, status: 'possible_duplicate', salaryOf: null, salarySuggested: false },
      { amount: 944000, status: 'new', salarySuggested: true },
    ]);
  });

  it('suggests the salary among the incomes of a statement', async () => {
    const line = (fitId: string, amount: string) =>
      `<STMTTRN>\n<TRNTYPE>OTHER\n<DTPOSTED>20260804\n<TRNAMT>${amount}\n<FITID>${fitId}\n<MEMO>Pix recebido`;
    const ofx = `
OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKACCTFROM><BANKID>0001<ACCTID>salary-preview</BANKACCTFROM>
<BANKTRANLIST>
${line('p1', '9440.00')}
${line('p2', '617.27')}
</BANKTRANLIST>
</OFX>`;

    const res = await request(app)
      .post('/transactions/import/preview')
      .set(auth)
      .send({ file: Buffer.from(ofx, 'utf8').toString('base64url'), accountId: checkingId })
      .expect(200);

    const salaryOf = {
      recurringTransactionId: salaryId,
      occurrenceDate: '2026-08-06T03:00:00.000Z',
      periodStart: '2026-08-05T03:00:00.000Z',
      periodEnd: '2026-09-05T03:00:00.000Z',
    };
    expect(res.body.data.items).toMatchObject([
      { amount: 944000, salaryOf, salarySuggested: true },
      { amount: 61727, salaryOf, salarySuggested: false },
    ]);
  });
});

describe('Free balance window with the salary paid early', () => {
  it('moves the window to the next salary once a linked income paid this one', async () => {
    const owner = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'salary-window',
        email: `salary-window${Date.now()}@test.com`,
        password: 'password123',
      });
    const auth = { Authorization: `Bearer ${owner.body.data.accessToken as string}` };
    const [checking] = (await request(app).get('/accounts').set(auth)).body.data;
    const category = await request(app)
      .post('/categories/create')
      .set(auth)
      .send({ name: `Renda ${Date.now()}` });
    const today = spMidnight(new Date());
    const { year, month, day } = spParts(today);
    const salaryDate = spMidnightPlusDays(year, month, day, 2);
    const recurrence = await request(app)
      .post('/recurring-transactions')
      .set(auth)
      .send({
        type: 'income',
        title: 'Salário',
        amount: 600000,
        categoryId: category.body.data.id,
        frequency: 'monthly',
        dayOfMonth: spParts(salaryDate).day,
        startDate: salaryDate.toISOString(),
      })
      .expect(201);
    const getFreeBalance = async () =>
      (await request(app).get('/overview/forecast').set(auth).expect(200)).body.data.freeBalance;
    const getUntil = async () => new Date((await getFreeBalance()).until);

    const before = await getUntil();
    expect(before.getTime()).toBe(salaryDate.getTime());

    await request(app)
      .post('/transactions/import')
      .set(auth)
      .send({
        accountId: checking.id,
        accountKey: '0001:salary-window',
        through: today.toISOString(),
        items: [
          {
            externalId: '0001:salary-window:1',
            type: 'income',
            title: 'Pix salário',
            amount: 600000,
            date: today.toISOString(),
            categoryId: category.body.data.id,
            recurringTransactionId: recurrence.body.data.id,
          },
        ],
      })
      .expect(201);

    const after = await getUntil();
    const twentyDays = spMidnightPlusDays(year, month, day, 22);
    expect(after.getTime()).toBeGreaterThan(twentyDays.getTime());
    // O Pix já está no saldo: a ocorrência paga não pode entrar de novo como renda prevista.
    expect((await getFreeBalance()).components.otherIncome).toBe(0);
  });
});
