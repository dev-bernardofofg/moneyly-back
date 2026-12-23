import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import { recurringTransactions } from '@infra/db/schema';
import { app } from '../../src/server';

const SUFFIX = `${Date.now()}`;
const NEXT_MONTH = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString();

describe('idempotent recurring creation (BCON-02)', () => {
  let token: string;
  let userId: string;
  let categoryId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const sendRecurring = (extra: Record<string, unknown>) =>
    request(app)
      .post('/recurring-transactions')
      .set(auth())
      .send({
        type: 'expense',
        title: 'Aluguel',
        amount: 150000,
        categoryId,
        frequency: 'monthly',
        dayOfMonth: 28,
        ...extra,
      });

  const sendConversion = (extra: Record<string, unknown>) =>
    request(app)
      .post('/recurring-transactions/from-subscription')
      .set(auth())
      .send({
        title: 'Netflix',
        amount: 5590,
        categoryId,
        cadence: 'monthly',
        nextEstimatedDate: NEXT_MONTH,
        ...extra,
      });

  const rowsByTitle = (title: string) =>
    db
      .select()
      .from(recurringTransactions)
      .where(and(eq(recurringTransactions.userId, userId), eq(recurringTransactions.title, title)));

  beforeAll(async () => {
    const signUp = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'Idempotent recurring',
        email: `idempotent-recurring-${SUFFIX}@test.com`,
        password: 'password123',
      });
    token = signUp.body.data.accessToken;
    userId = signUp.body.data.user.id;
    categoryId = (
      await request(app)
        .post('/categories/create')
        .set(auth())
        .send({ name: `Recurring ${SUFFIX}` })
    ).body.data.id;
  });

  describe('POST /recurring-transactions', () => {
    it('keeps creating a row per request when no key is sent, as old clients do', async () => {
      await sendRecurring({ title: 'Sem chave' }).expect(201);
      await sendRecurring({ title: 'Sem chave' }).expect(201);

      expect(await rowsByTitle('Sem chave')).toHaveLength(2);
    });

    it('returns the original recurrence when the same key is sent again', async () => {
      const first = await sendRecurring({ title: 'Com chave', idempotencyKey: 'rc-1' }).expect(201);
      const second = await sendRecurring({ title: 'Com chave', idempotencyKey: 'rc-1' }).expect(
        201
      );

      expect(second.body.data.id).toBe(first.body.data.id);
      expect(await rowsByTitle('Com chave')).toHaveLength(1);
    });

    it('creates a single recurrence for a simultaneous double submit', async () => {
      const responses = await Promise.all(
        [1, 2, 3].map(() => sendRecurring({ title: 'Corrida', idempotencyKey: 'rc-race' }))
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
      expect(new Set(responses.map((response) => response.body.data.id)).size).toBe(1);
      expect(await rowsByTitle('Corrida')).toHaveLength(1);
    });
  });

  describe('POST /recurring-transactions/from-subscription', () => {
    it('rejects the same title again when no key is sent', async () => {
      await sendConversion({ title: 'Spotify' }).expect(201);

      await sendConversion({ title: 'Spotify' }).expect(409);
    });

    it('returns the converted recurrence on a retry instead of a 409 on its own title', async () => {
      const first = await sendConversion({ idempotencyKey: 'sub-1' }).expect(201);
      const second = await sendConversion({ idempotencyKey: 'sub-1' }).expect(201);

      expect(second.body.data.id).toBe(first.body.data.id);
      expect(await rowsByTitle('Netflix')).toHaveLength(1);
    });

    it('creates one recurrence for a simultaneous double click', async () => {
      const responses = await Promise.all(
        [1, 2, 3].map(() => sendConversion({ title: 'Disney', idempotencyKey: 'sub-race' }))
      );

      expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
      expect(await rowsByTitle('Disney')).toHaveLength(1);
    });
  });
});
