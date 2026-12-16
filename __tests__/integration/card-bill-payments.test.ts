/**
 * Integration tests for card bill payment status (manual + detected on import)
 */

import request from 'supertest';
import { spDayString, spMidnight } from '@core/helpers/dates';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import { app } from '../../src/server';

const ofx = (rows: Array<{ fitId: string; date: string; amount: string; memo: string }>) => `
OFXHEADER:100
DATA:OFXSGML
<OFX>
<BANKTRANLIST>
${rows
  .map(
    (row) =>
      `<STMTTRN>\n<TRNTYPE>OTHER\n<DTPOSTED>${row.date}\n<TRNAMT>${row.amount}\n<FITID>${row.fitId}\n<MEMO>${row.memo}`
  )
  .join('\n')}
</BANKTRANLIST>
</OFX>`;

type PreviewItem = {
  externalId: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  status: string;
};

describe('Card bill payments', () => {
  let token: string;
  let categoryId: string;
  let checkingId: string;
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

  // Compra em 10/09 num cartão que fecha 25 e vence 5 → fatura de 05/10.
  const purchase = (accountId: string, amount: number) =>
    request(app)
      .post('/transactions/create')
      .set(auth())
      .send({
        type: 'expense',
        title: 'Compra',
        amount,
        category: categoryId,
        date: '2026-09-10',
        accountId,
      })
      .expect(201);

  // Pagamento no extrato do cartão e no da conta corrente.
  const cardPayment = (accountId: string, fitId: string, date: string, amount: string) =>
    importBillPayments(accountId, ofx([{ fitId, date, amount, memo: 'PAGAMENTO ON LINE' }]));
  const checkingPayment = (fitId: string, date: string, amount: string) =>
    importBillPayments(
      checkingId,
      ofx([{ fitId, date, amount: `-${amount}`, memo: 'PAGAMENTO FATURA CARTAO' }])
    );

  const billOf = async (accountId: string, periodId: string) => {
    const res = await request(app)
      .get('/overview/card-bills')
      .set(auth())
      .query({ periodId })
      .expect(200);
    return res.body.data.bills.find((bill: { accountId: string }) => bill.accountId === accountId);
  };

  const importBillPayments = async (accountId: string, content: string) => {
    const preview = await request(app)
      .post('/transactions/import/preview')
      .set(auth())
      .send({ file: Buffer.from(content, 'utf8').toString('base64url'), accountId })
      .expect(200);
    const billPayments = (preview.body.data.items as PreviewItem[])
      .filter((item) => item.status === 'bill_payment')
      .map(({ externalId, type, amount, date }) => ({ externalId, type, amount, date }));
    const res = await request(app)
      .post('/transactions/import')
      .set(auth())
      .send({
        accountId,
        accountKey: preview.body.data.accountKey,
        through: preview.body.data.through,
        items: [],
        billPayments,
      })
      .expect(201);
    return res.body.data.billsPaid as number;
  };

  beforeAll(async () => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name: 'Bills', email: `bills-paid${Date.now()}@test.com`, password: 'password123' });
    token = res.body.data.accessToken;
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Bills ${Date.now()}` });
    categoryId = category.body.data.id;
    const [checking] = (await request(app).get('/accounts').set(auth())).body.data;
    checkingId = checking.id;
    userId = checking.userId;
  });

  it('marks a bill as paid and back to pending by hand', async () => {
    const cardId = await createCard('Cartão Manual');
    const { periodId } = (await purchase(cardId, 5000)).body.data;

    const pending = await billOf(cardId, periodId);
    expect(pending.dueDate.slice(0, 10)).toBe('2026-10-05');
    expect(pending.payment).toBeNull();

    await request(app)
      .post(`/accounts/${cardId}/bill-payment`)
      .set(auth())
      .send({ dueDate: '2026-10-05' })
      .expect(200);
    expect((await billOf(cardId, periodId)).payment).toMatchObject({ source: 'manual' });

    await request(app)
      .delete(`/accounts/${cardId}/bill-payment/2026-10-05`)
      .set(auth())
      .expect(200);
    expect((await billOf(cardId, periodId)).payment).toBeNull();
  });

  it('rejects a bill payment on a checking account', async () => {
    await request(app)
      .post(`/accounts/${checkingId}/bill-payment`)
      .set(auth())
      .send({ dueDate: '2026-10-05' })
      .expect(400);
  });

  it('detects the payment on the card statement', async () => {
    const cardId = await createCard('Cartão Extrato');
    const { periodId } = (await purchase(cardId, 3000)).body.data;

    const billsPaid = await importBillPayments(
      cardId,
      ofx([{ fitId: 'p1', date: '20261004', amount: '30.00', memo: 'PAGAMENTO ON LINE' }])
    );

    expect(billsPaid).toBe(1);
    expect((await billOf(cardId, periodId)).payment).toMatchObject({ source: 'import' });
  });

  it('does not mark the bill paid by a partial or advance payment', async () => {
    const cardId = await createCard('Cartão Parcial');
    const { periodId } = (await purchase(cardId, 8000)).body.data;

    const billsPaid = await importBillPayments(
      cardId,
      ofx([{ fitId: 'p3', date: '20261001', amount: '20.00', memo: 'PAGAMENTO ON LINE' }])
    );

    expect(billsPaid).toBe(0);
    expect((await billOf(cardId, periodId)).payment).toBeNull();
  });

  it('detects the payment on the checking statement by the bill amount', async () => {
    const cardId = await createCard('Cartão Valor');
    const { periodId } = (await purchase(cardId, 12345)).body.data;

    const billsPaid = await importBillPayments(
      checkingId,
      ofx([{ fitId: 'p2', date: '20261005', amount: '-123.45', memo: 'PAGAMENTO FATURA CARTAO' }])
    );

    expect(billsPaid).toBe(1);
    expect((await billOf(cardId, periodId)).payment).toMatchObject({ source: 'import' });
  });

  // Em 22/10 o vencimento mais perto é 05/11, ainda aberto: a de 05/10 continua sendo a do pagamento.
  it('marks a late payment on the checking statement with two cards', async () => {
    const cardId = await createCard('Cartão Atraso Um');
    await createCard('Cartão Atraso Dois');
    const { periodId } = (await purchase(cardId, 77777)).body.data;

    const billsPaid = await checkingPayment('late-1', '20261022', '777.77');

    expect(billsPaid).toBe(1);
    expect((await billOf(cardId, periodId)).payment).toMatchObject({ source: 'import' });
  });

  // Parcelas 2 e 3 da compra caem em 05/11 e 05/12: o total de 05/11 é só previsão.
  it('does not mark a closed bill whose total is only projected installments', async () => {
    const cardId = await createCard('Cartão Só Parcelas');
    const line = (externalId: string, title: string, amount: number) => ({
      externalId,
      type: 'expense',
      title,
      amount,
      date: spMidnight('2026-09-10').toISOString(),
      categoryId,
    });
    await request(app)
      .post('/transactions/import')
      .set(auth())
      .send({
        accountId: cardId,
        accountKey: 'nubank:fatura',
        through: spMidnight('2026-10-05').toISOString(),
        billDueDate: spMidnight('2026-10-05').toISOString(),
        items: [
          line('nubank-pdf:parcelada', 'Loja - Parcela 1/3', 10000),
          line('nubank-pdf:mercado', 'Mercado', 5000),
        ],
      })
      .expect(201);

    // Em 28/10 a fatura de 05/11 já fechou, mas só se conhece a parcela prevista dela.
    expect(await cardPayment(cardId, 'projected-1', '20261028', '100.00')).toBe(0);
    // Valor da fatura de 05/10, que veio das linhas importadas.
    expect(await cardPayment(cardId, 'imported-1', '20261028', '150.00')).toBe(1);
  });

  // Fatura de 05/11 num cartão que fecha 25: aberta até 24/10.
  it('does not mark an open bill with nothing known about it', async () => {
    const cardId = await createCard('Cartão Sem Informado');

    expect(await cardPayment(cardId, 'open-1', '20261023', '30.00')).toBe(0);
    expect(await cardPayment(cardId, 'closed-1', '20261026', '30.00')).toBe(1);
  });

  it('does not mark an open bill when the payment covers the informed amount', async () => {
    const cardId = await createCard('Cartão Informado');
    await cardOpenBillRepository.upsert({
      userId,
      accountId: cardId,
      dueDate: spMidnight('2026-11-05'),
      amount: 4000,
      informedAt: spMidnight('2026-10-10'),
    });

    expect(await cardPayment(cardId, 'open-2', '20261023', '10.00')).toBe(0);
    expect(await cardPayment(cardId, 'open-3', '20261023', '50.00')).toBe(0);
    expect(await cardPayment(cardId, 'open-4', '20261023', '40.00')).toBe(0);
    expect(await cardPayment(cardId, 'closed-4', '20261026', '40.00')).toBe(1);
  });

  it('does not mark an open bill by its amount on the checking statement', async () => {
    const cardId = await createCard('Cartão Aberto Um');
    await createCard('Cartão Aberto Dois');
    await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({
        type: 'expense',
        title: 'Compra',
        amount: 54321,
        category: categoryId,
        date: '2026-10-10',
        accountId: cardId,
      })
      .expect(201);

    expect(await checkingPayment('open-5', '20261023', '543.21')).toBe(0);
    expect(await checkingPayment('closed-5', '20261026', '543.21')).toBe(1);
  });
});

describe('Card credit limit', () => {
  let token: string;
  let categoryId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({ name: 'Limit', email: `card-limit${Date.now()}@test.com`, password: 'password123' });
    token = res.body.data.accessToken;
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Limit ${Date.now()}` });
    categoryId = category.body.data.id;
  });

  it('counts unpaid bills still to come against the limit', async () => {
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({
        type: 'credit_card',
        name: 'Cartão Limite',
        closingDay: 28,
        dueDay: 10,
        creditLimit: 100000,
      })
      .expect(201);
    const cardId = card.body.data.id as string;
    expect(card.body.data.creditLimit).toBe(100000);

    // Compra de hoje vai para uma fatura que ainda vai vencer.
    const spend = (amount: number) =>
      request(app)
        .post('/transactions/create')
        .set(auth())
        .send({ type: 'expense', title: 'Compra', amount, category: categoryId, accountId: cardId })
        .expect(201);
    await spend(20000);
    const { periodId } = (await spend(5000)).body.data;

    const billOf = async () =>
      (
        await request(app).get('/overview/card-bills').set(auth()).query({ periodId }).expect(200)
      ).body.data.bills.find((bill: { accountId: string }) => bill.accountId === cardId);

    const bill = await billOf();
    expect(bill.limit).toEqual({ total: 100000, used: 25000, available: 75000 });

    await request(app)
      .post(`/accounts/${cardId}/bill-payment`)
      .set(auth())
      // A das compras: no período atual a tela pode mostrar antes a anterior, sem valor.
      .send({ dueDate: spDayString(invoiceDueDate(spMidnight(new Date()), 28, 10)) })
      .expect(200);
    expect((await billOf()).limit).toEqual({ total: 100000, used: 0, available: 100000 });
  });

  it('rejects a limit on a checking account', async () => {
    const accounts = await request(app).get('/accounts').set(auth()).expect(200);
    await request(app)
      .put(`/accounts/${accounts.body.data[0].id}`)
      .set(auth())
      .send({ creditLimit: 1000 })
      .expect(400);
  });
});
