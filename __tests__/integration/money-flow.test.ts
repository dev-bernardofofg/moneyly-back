// Os movimentos são de hoje para caírem no mesmo período em qualquer dia de execução.

import request from 'supertest';
import { spDayString, spMidnightPlusDays, spParts } from '@core/helpers/dates';
import { app } from '../../src/server';

const SALARY = 500000;
const GROCERIES = 4000;
const MOVED = 30000;
const BILL = 150000;

const dayAt = (offset: number) => {
  const { year, month, day } = spParts(new Date());
  return spMidnightPlusDays(year, month, day, offset);
};

const statement = (fitId: string) => `
OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKACCTFROM><BANKID>0077<ACCTID>conta-${fitId}</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>${spDayString(dayAt(0)).replace(/-/g, '')}
<TRNAMT>-1500.00
<FITID>${fitId}
<MEMO>PAGAMENTO FATURA CARTAO
</BANKTRANLIST>
</OFX>`;

type PreviewItem = {
  externalId: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  status: string;
};

describe('Money flow', () => {
  let token: string;
  let otherToken: string;
  let categoryId: string;
  let categoryName: string;
  let checkingId: string;
  let otherId: string;
  let cardId: string;
  let periodId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const signUp = async (name: string) =>
    (
      await request(app)
        .post('/auth/sign-up')
        .send({ name, email: `${name}-${Date.now()}@test.com`, password: 'password123' })
        .expect(201)
    ).body.data.accessToken as string;

  const createAccount = async (body: Record<string, unknown>) =>
    (await request(app).post('/accounts').set(auth()).send(body).expect(201)).body.data
      .id as string;

  const createTransaction = async (body: Record<string, unknown>) =>
    (
      await request(app)
        .post('/transactions/create')
        .set(auth())
        .send({ category: categoryId, date: spDayString(dayAt(0)), ...body })
        .expect(201)
    ).body.data as { periodId: string };

  const importStatement = async (content: string) => {
    const file = Buffer.from(content, 'utf8').toString('base64url');
    const preview = (
      await request(app)
        .post('/transactions/import/preview')
        .set(auth())
        .send({ file, accountId: checkingId })
        .expect(200)
    ).body.data as { accountKey: string; through: string; items: PreviewItem[] };
    const billPayments = preview.items
      .filter((item) => item.status === 'bill_payment')
      .map(({ externalId, type, amount, date }) => ({ externalId, type, amount, date }));

    await request(app)
      .post('/transactions/import')
      .set(auth())
      .send({
        accountId: checkingId,
        accountKey: preview.accountKey,
        through: preview.through,
        items: [],
        billPayments,
      })
      .expect(201);
  };

  beforeAll(async () => {
    token = await signUp('money-flow');
    otherToken = await signUp('money-flow-other');
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Fluxo ${Date.now()}` });
    categoryId = category.body.data.id;
    categoryName = category.body.data.name;
    checkingId = (await request(app).get('/accounts').set(auth()).expect(200)).body.data[0].id;
    otherId = await createAccount({ type: 'checking', name: 'Reserva' });
    // Fecha uma semana antes de hoje e vence hoje.
    cardId = await createAccount({
      type: 'credit_card',
      name: 'Cartão Fluxo',
      closingDay: spParts(dayAt(-7)).day,
      dueDay: spParts(dayAt(0)).day,
    });

    const income = await createTransaction({ type: 'income', title: 'Salário', amount: SALARY });
    periodId = income.periodId;
    await createTransaction({ type: 'expense', title: 'Mercado', amount: GROCERIES });
    await createTransaction({
      type: 'expense',
      title: 'Compra no cartão',
      amount: BILL,
      accountId: cardId,
      date: spDayString(dayAt(-10)),
    });
    await request(app)
      .post('/transfers')
      .set(auth())
      .send({
        fromAccountId: checkingId,
        toAccountId: otherId,
        amount: MOVED,
        date: spDayString(dayAt(0)),
      })
      .expect(201);
    await importStatement(statement('flow-1'));
  });

  it('returns where the money of the period came from and where it went', async () => {
    const res = await request(app)
      .get('/overview/money-flow')
      .set(auth())
      .query({ periodId })
      .expect(200);
    const flow = res.body.data;
    const category = { accountId: checkingId, categoryId, name: categoryName, count: 1 };

    expect(flow.periodId).toBe(periodId);
    expect(flow.accounts).toHaveLength(2);
    expect(flow.accounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: checkingId, type: 'checking', isActive: true }),
        { accountId: otherId, name: 'Reserva', type: 'checking', isActive: true },
      ])
    );
    expect(flow.income).toEqual([{ ...category, amount: SALARY }]);
    expect(flow.expenses).toEqual([{ ...category, amount: GROCERIES }]);
    expect(flow.transfers).toEqual([
      { fromAccountId: checkingId, toAccountId: otherId, amount: MOVED, count: 1 },
    ]);
    expect(flow.billPayments).toEqual([
      {
        accountId: checkingId,
        date: dayAt(0).toISOString(),
        amount: BILL,
        cardId,
        cardName: 'Cartão Fluxo',
        dueDate: dayAt(0).toISOString(),
      },
    ]);
  });

  it('answers the current period when none is asked', async () => {
    const res = await request(app).get('/overview/money-flow').set(auth()).expect(200);

    expect(res.body.data.periodId).toBe(periodId);
  });

  it('does not show the period of another user', async () => {
    await request(app)
      .get('/overview/money-flow')
      .set('Authorization', `Bearer ${otherToken}`)
      .query({ periodId })
      .expect(404);
  });

  it('rejects a period id that is not a uuid', async () => {
    await request(app)
      .get('/overview/money-flow')
      .set(auth())
      .query({ periodId: 'abc' })
      .expect(400);
  });
});
