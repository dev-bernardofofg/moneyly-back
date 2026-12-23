import { eq } from 'drizzle-orm';
import request from 'supertest';
import { db } from '@infra/db';
import { budgets, categories, recurringTransactions, transactions, users } from '@infra/db/schema';
import { app } from '../../src/server';

function one<T>(rows: T[]): T {
  const [row] = rows;
  if (!row) throw new Error('linha esperada');
  return row;
}

describe('DELETE /categories/delete/:id', () => {
  let authToken: string;
  let userId: string;

  const createCategory = async (name: string) => {
    const response = await request(app)
      .post('/categories/create')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name });
    return response.body.data.id as string;
  };

  const deleteCategory = (id: string) =>
    request(app).delete(`/categories/delete/${id}`).set('Authorization', `Bearer ${authToken}`);

  beforeAll(async () => {
    const email = `category-delete${Date.now()}@test.com`;
    const signUp = await request(app)
      .post('/auth/sign-up')
      .send({ name: 'Category Delete', email, password: 'password123' });
    authToken = signUp.body.data.accessToken;
    userId = one(await db.select().from(users).where(eq(users.email, email))).id;
  });

  it('deletes an own category that nothing references', async () => {
    const id = await createCategory('Sem uso');

    await deleteCategory(id).expect(200);

    expect(await db.select().from(categories).where(eq(categories.id, id))).toHaveLength(0);
  });

  it('refuses to delete a category with transactions and keeps them', async () => {
    const id = await createCategory('Com lançamento');
    const created = await request(app)
      .post('/transactions/create')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        type: 'expense',
        title: 'Mercado',
        amount: 4550,
        category: id,
        date: new Date().toISOString(),
      })
      .expect(201);

    const response = await deleteCategory(id).expect(409);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toMatch(/lançamento/);
    expect(
      await db.select().from(transactions).where(eq(transactions.id, created.body.data.id))
    ).toHaveLength(1);
    expect(await db.select().from(categories).where(eq(categories.id, id))).toHaveLength(1);
  });

  it('refuses to delete a category with a recurring transaction and keeps it', async () => {
    const id = await createCategory('Com recorrência');
    const recurring = one(
      await db
        .insert(recurringTransactions)
        .values({
          userId,
          type: 'expense',
          title: 'Aluguel',
          amount: 100000,
          categoryId: id,
          frequency: 'monthly',
          dayOfMonth: 5,
          nextExecution: new Date('2027-01-05T03:00:00Z'),
        })
        .returning()
    );

    await deleteCategory(id).expect(409);

    expect(
      await db
        .select()
        .from(recurringTransactions)
        .where(eq(recurringTransactions.id, recurring.id))
    ).toHaveLength(1);
  });

  it('refuses to delete a category with a budget and keeps it', async () => {
    const id = await createCategory('Com orçamento');
    const budget = one(
      await db.insert(budgets).values({ userId, categoryId: id, monthlyLimit: 50000 }).returning()
    );

    await deleteCategory(id).expect(409);

    expect(await db.select().from(budgets).where(eq(budgets.id, budget.id))).toHaveLength(1);
  });

  it('rejects the raw delete at the database when rows still reference the category', async () => {
    const id = await createCategory('Protegida pelo banco');
    await db.insert(budgets).values({ userId, categoryId: id, monthlyLimit: 50000 });

    await expect(db.delete(categories).where(eq(categories.id, id))).rejects.toMatchObject({
      cause: { code: '23503' },
    });
    expect(await db.select().from(budgets).where(eq(budgets.categoryId, id))).toHaveLength(1);
  });

  it('answers 404 for a category of another user', async () => {
    const otherEmail = `category-delete-other${Date.now()}@test.com`;
    const otherSignUp = await request(app)
      .post('/auth/sign-up')
      .send({ name: 'Other', email: otherEmail, password: 'password123' });
    const created = await request(app)
      .post('/categories/create')
      .set('Authorization', `Bearer ${otherSignUp.body.data.accessToken}`)
      .send({ name: 'Alheia' });

    await deleteCategory(created.body.data.id).expect(404);
  });
});
