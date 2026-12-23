import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import { transactions, transfers } from '@infra/db/schema';
import { app } from '../../src/server';

const SUFFIX = `${Date.now()}`;

describe('idempotent manual creation (BLOG-27)', () => {
  let token: string;
  let userId: string;
  let categoryId: string;
  let mainId: string;
  let otherId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const signUp = async (label: string) => {
    const response = await request(app)
      .post('/auth/sign-up')
      .send({ name: label, email: `${label}-${SUFFIX}@test.com`, password: 'password123' });
    return response.body.data;
  };

  const sendTransaction = (extra: Record<string, unknown>, bearer = token) =>
    request(app)
      .post('/transactions/create')
      .set({ Authorization: `Bearer ${bearer}` })
      .send({
        type: 'expense',
        title: 'Mercado',
        amount: 4550,
        category: categoryId,
        date: new Date().toISOString(),
        ...extra,
      });

  const sendTransfer = (extra: Record<string, unknown>) =>
    request(app)
      .post('/transfers')
      .set(auth())
      .send({
        fromAccountId: otherId,
        toAccountId: mainId,
        amount: 1000,
        date: '2026-10-01',
        ...extra,
      });

  const transactionRows = (key: string) =>
    db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.idempotencyKey, key)));

  beforeAll(async () => {
    const data = await signUp('idempotent');
    token = data.accessToken;
    userId = data.user.id;
    const category = await request(app)
      .post('/categories/create')
      .set(auth())
      .send({ name: `Idempotent ${SUFFIX}` });
    categoryId = category.body.data.id;
    mainId = (await request(app).get('/accounts').set(auth())).body.data[0].id;
    otherId = (
      await request(app)
        .post('/accounts')
        .set(auth())
        .send({ type: 'checking', name: 'Outra' })
        .expect(201)
    ).body.data.id;
  });

  describe('POST /transactions/create', () => {
    it('keeps creating a row per request when no key is sent, as old clients do', async () => {
      const first = await sendTransaction({ title: 'Sem chave' }).expect(201);
      const second = await sendTransaction({ title: 'Sem chave' }).expect(201);

      expect(second.body.data.id).not.toBe(first.body.data.id);
    });

    it('returns the original row when the same key is sent again', async () => {
      const key = `tx-${SUFFIX}-retry`;

      const first = await sendTransaction({ idempotencyKey: key }).expect(201);
      const second = await sendTransaction({ idempotencyKey: key }).expect(201);

      expect(second.body.data.id).toBe(first.body.data.id);
      expect(await transactionRows(key)).toHaveLength(1);
    });

    it('creates a single row and answers every request of a simultaneous double submit', async () => {
      const key = `tx-${SUFFIX}-race`;

      const responses = await Promise.all(
        [1, 2, 3, 4].map(() => sendTransaction({ idempotencyKey: key }))
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201, 201]);
      expect(new Set(responses.map((response) => response.body.data.id)).size).toBe(1);
      expect(await transactionRows(key)).toHaveLength(1);
    });

    it('treats different keys as different submits', async () => {
      const first = await sendTransaction({ idempotencyKey: `tx-${SUFFIX}-a` }).expect(201);
      const second = await sendTransaction({ idempotencyKey: `tx-${SUFFIX}-b` }).expect(201);

      expect(second.body.data.id).not.toBe(first.body.data.id);
    });

    it('scopes the key to the user', async () => {
      const key = `tx-${SUFFIX}-shared`;
      const other = await signUp('idempotent-other');
      const otherCategory = await request(app)
        .post('/categories/create')
        .set({ Authorization: `Bearer ${other.accessToken}` })
        .send({ name: `Other ${SUFFIX}` });

      const mine = await sendTransaction({ idempotencyKey: key }).expect(201);
      const theirs = await sendTransaction(
        { idempotencyKey: key, category: otherCategory.body.data.id },
        other.accessToken
      ).expect(201);

      expect(theirs.body.data.id).not.toBe(mine.body.data.id);
    });

    it('rejects an empty or oversized key', async () => {
      await sendTransaction({ idempotencyKey: '' }).expect(400);
      await sendTransaction({ idempotencyKey: 'x'.repeat(129) }).expect(400);
    });
  });

  describe('POST /transfers', () => {
    it('keeps creating a row per request when no key is sent', async () => {
      const first = await sendTransfer({}).expect(201);
      const second = await sendTransfer({}).expect(201);

      expect(second.body.data.id).not.toBe(first.body.data.id);
    });

    it('returns the original transfer when the same key is sent again', async () => {
      const key = `tf-${SUFFIX}-retry`;

      const first = await sendTransfer({ idempotencyKey: key }).expect(201);
      const second = await sendTransfer({ idempotencyKey: key }).expect(201);

      expect(second.body.data.id).toBe(first.body.data.id);
    });

    it('creates a single transfer for a simultaneous double submit', async () => {
      const key = `tf-${SUFFIX}-race`;

      const responses = await Promise.all(
        [1, 2, 3].map(() => sendTransfer({ idempotencyKey: key }))
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
      expect(new Set(responses.map((response) => response.body.data.id)).size).toBe(1);
      const rows = await db
        .select()
        .from(transfers)
        .where(and(eq(transfers.userId, userId), eq(transfers.idempotencyKey, key)));
      expect(rows).toHaveLength(1);
    });
  });
});
