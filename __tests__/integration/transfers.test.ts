/**
 * Integration tests for transfers between checking accounts (manual + matched on import)
 */

import request from 'supertest';
import { eq } from 'drizzle-orm';
import { spMidnight } from '@core/helpers/dates';
import { db } from '@infra/db';
import { recurringTransactions, transactions } from '@infra/db/schema';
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
  title: string;
  status: string;
  transferOf: { transactionId: string; accountId: string } | null;
};

describe('Transfers', () => {
  let token: string;
  let categoryId: string;
  let mainId: string;
  let otherId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const balances = async () => {
    const res = await request(app).get('/accounts').set(auth()).expect(200);
    return Object.fromEntries(
      res.body.data.map((account: { id: string; currentBalance: number | null }) => [
        account.id,
        account.currentBalance,
      ])
    );
  };

  beforeAll(async () => {
    const res = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'Transfers',
        email: `transfers${Date.now()}@test.com`,
        password: 'password123',
      });
    token = res.body.data.accessToken;
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Transfers ${Date.now()}` });
    categoryId = category.body.data.id;
    mainId = (await request(app).get('/accounts').set(auth())).body.data[0].id;
    otherId = (
      await request(app)
        .post('/accounts')
        .set(auth())
        .send({
          type: 'checking',
          name: 'Nubank',
          openingBalance: 100000,
          openingBalanceDate: '2026-09-01',
        })
        .expect(201)
    ).body.data.id;
    await request(app)
      .put(`/accounts/${mainId}`)
      .set(auth())
      .send({ openingBalance: 50000, openingBalanceDate: '2026-09-01' })
      .expect(200);
  });

  it('moves money between accounts without counting as income or expense', async () => {
    const before = await request(app).get('/overview/forecast').set(auth()).expect(200);

    await request(app)
      .post('/transfers')
      .set(auth())
      .send({ fromAccountId: otherId, toAccountId: mainId, amount: 30000, date: '2026-10-01' })
      .expect(201);

    expect(await balances()).toMatchObject({ [otherId]: 70000, [mainId]: 80000 });
    const after = await request(app).get('/overview/forecast').set(auth()).expect(200);
    expect(after.body.data.freeBalance.total).toBe(before.body.data.freeBalance.total);
  });

  it('rejects a transfer to a card or to the same account', async () => {
    const card = await request(app)
      .post('/accounts')
      .set(auth())
      .send({ type: 'credit_card', name: 'Cartão T', closingDay: 25, dueDay: 5 })
      .expect(201);
    await request(app)
      .post('/transfers')
      .set(auth())
      .send({
        fromAccountId: mainId,
        toAccountId: card.body.data.id,
        amount: 100,
        date: '2026-10-01',
      })
      .expect(400);
    await request(app)
      .post('/transfers')
      .set(auth())
      .send({ fromAccountId: mainId, toAccountId: mainId, amount: 100, date: '2026-10-01' })
      .expect(400);
  });

  it('pairs a statement row with the other side already in another account', async () => {
    // PIX saiu do Nubank (lançado à mão) e entra no extrato da conta principal.
    const pix = await request(app)
      .post('/transactions/create')
      .set(auth())
      .send({
        type: 'expense',
        title: 'PIX para mim',
        amount: 25000,
        category: categoryId,
        date: '2026-10-02',
        accountId: otherId,
      })
      .expect(201);
    const content = ofx([
      { fitId: 't1', date: '20261003', amount: '250.00', memo: 'PIX RECEBIDO' },
    ]);
    const file = Buffer.from(content, 'utf8').toString('base64url');

    const preview = await request(app)
      .post('/transactions/import/preview')
      .set(auth())
      .send({ file, accountId: mainId })
      .expect(200);
    const [item] = preview.body.data.items as PreviewItem[];
    expect(item).toMatchObject({
      status: 'transfer',
      transferOf: { transactionId: pix.body.data.id, accountId: otherId },
    });

    const balanceBefore = await balances();
    const confirm = await request(app)
      .post('/transactions/import')
      .set(auth())
      .send({
        accountId: mainId,
        accountKey: preview.body.data.accountKey,
        through: preview.body.data.through,
        items: [
          {
            externalId: item!.externalId,
            type: item!.type,
            amount: item!.amount,
            date: item!.date,
            title: item!.title,
            transferOf: item!.transferOf!.transactionId,
          },
        ],
      })
      .expect(201);
    expect(confirm.body.data).toMatchObject({ created: 0, transfers: 1 });

    // A despesa do Nubank virou a saída da transferência: o saldo dele não muda, o da principal sobe.
    expect(await balances()).toMatchObject({
      [otherId]: balanceBefore[otherId],
      [mainId]: balanceBefore[mainId] + 25000,
    });
    await request(app).get(`/transactions/${pix.body.data.id}`).set(auth()).expect(404);

    const again = await request(app)
      .post('/transactions/import/preview')
      .set(auth())
      .send({ file, accountId: mainId })
      .expect(200);
    expect(again.body.data.items[0].status).toBe('imported');

    // Sem periodId a listagem usa o período atual, que muda com o relógio.
    const list = await request(app)
      .get('/transfers')
      .query({ periodId: pix.body.data.periodId })
      .set(auth())
      .expect(200);
    expect(list.body.data).toHaveLength(2);
  });

  it('offers a linked expense as the other side, but not a linked income', async () => {
    const launch = async (type: 'income' | 'expense', amount: number) => {
      const res = await request(app)
        .post('/transactions/create')
        .set(auth())
        .send({
          type,
          title: 'Conta ligada',
          amount,
          category: categoryId,
          date: '2026-10-10',
          accountId: otherId,
        })
        .expect(201);
      return res.body.data.id as string;
    };
    const link = async (id: string, type: 'income' | 'expense', amount: number) => {
      const [row] = await db
        .select({ userId: transactions.userId })
        .from(transactions)
        .where(eq(transactions.id, id));
      const [recurrence] = await db
        .insert(recurringTransactions)
        .values({
          userId: row!.userId,
          categoryId,
          title: 'Conta ligada',
          type,
          amount,
          frequency: 'monthly',
          dayOfMonth: 10,
          nextExecution: spMidnight('2026-11-10'),
        })
        .returning();
      await db
        .update(transactions)
        .set({ recurringTransactionId: recurrence!.id })
        .where(eq(transactions.id, id));
    };
    const expenseId = await launch('expense', 41100);
    await link(expenseId, 'expense', 41100);
    await link(await launch('income', 42200), 'income', 42200);
    const content = ofx([
      { fitId: 'linked-in', date: '20261010', amount: '411.00', memo: 'PIX RECEBIDO' },
      { fitId: 'linked-out', date: '20261010', amount: '-422.00', memo: 'PIX ENVIADO' },
    ]);

    const preview = await request(app)
      .post('/transactions/import/preview')
      .set(auth())
      .send({ file: Buffer.from(content, 'utf8').toString('base64url'), accountId: mainId })
      .expect(200);

    const items = preview.body.data.items as PreviewItem[];
    const byAmount = new Map(items.map((item) => [item.amount, item.transferOf]));
    expect(byAmount.get(41100)).toEqual({ transactionId: expenseId, accountId: otherId });
    expect(byAmount.get(42200)).toBeNull();
  });

  it('links both statements to a transfer typed in the app instead of repeating it', async () => {
    await request(app)
      .post('/transfers')
      .set(auth())
      .send({ fromAccountId: otherId, toAccountId: mainId, amount: 33300, date: '2026-10-20' })
      .expect(201);
    const before = await balances();

    const importLine = async (accountId: string, amount: string, fitId: string) => {
      const file = Buffer.from(
        ofx([{ fitId, date: '20261021', amount, memo: 'PIX' }]),
        'utf8'
      ).toString('base64url');
      const previewLine = async () => {
        const res = await request(app)
          .post('/transactions/import/preview')
          .set(auth())
          .send({ file, accountId })
          .expect(200);
        return res.body.data;
      };
      const data = await previewLine();
      const { externalId, type, amount: cents, date, title, status, duplicateOf } = data.items[0];
      expect(status).toBe('possible_duplicate');
      const confirm = await request(app)
        .post('/transactions/import')
        .set(auth())
        .send({
          accountId,
          accountKey: data.accountKey,
          through: data.through,
          items: [{ externalId, type, amount: cents, date, title, duplicateOf }],
        })
        .expect(201);
      expect(confirm.body.data).toMatchObject({ created: 0, transfers: 0, linked: 1 });
      expect((await previewLine()).items[0].status).toBe('imported');
    };

    await importLine(otherId, '-333.00', 'typed-out');
    await importLine(mainId, '333.00', 'typed-in');

    expect(await balances()).toEqual(before);
  });
});
