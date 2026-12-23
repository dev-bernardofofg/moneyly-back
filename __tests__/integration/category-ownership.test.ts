import request from 'supertest';
import { app } from '../../src/server';

describe('categoryId ownership in budgets and recurring transactions', () => {
  let tokenOwner: string;
  let tokenOther: string;
  let ownerCategoryId: string;

  const signUp = async (label: string) => {
    const response = await request(app)
      .post('/auth/sign-up')
      .send({
        name: `Ownership ${label}`,
        email: `category-ownership-${label}${Date.now()}@test.com`,
        password: 'password123',
      });
    return response.body.data.accessToken as string;
  };

  const recurringBody = (categoryId: string) => ({
    type: 'expense',
    title: 'Aluguel',
    amount: 100000,
    categoryId,
    frequency: 'monthly',
    dayOfMonth: 5,
  });

  beforeAll(async () => {
    tokenOwner = await signUp('owner');
    tokenOther = await signUp('other');
    const created = await request(app)
      .post('/categories/create')
      .set('Authorization', `Bearer ${tokenOwner}`)
      .send({ name: 'Categoria do dono' });
    ownerCategoryId = created.body.data.id;
  });

  describe('POST /budgets/', () => {
    it('refuses a category that belongs to another user', async () => {
      await request(app)
        .post('/budgets/')
        .set('Authorization', `Bearer ${tokenOther}`)
        .send({ categoryId: ownerCategoryId, monthlyLimit: 1000 })
        .expect(404);
    });

    it('answers the same way for a category that does not exist', async () => {
      const response = await request(app)
        .post('/budgets/')
        .set('Authorization', `Bearer ${tokenOther}`)
        .send({ categoryId: '00000000-0000-4000-8000-000000000000', monthlyLimit: 1000 })
        .expect(404);

      const foreign = await request(app)
        .post('/budgets/')
        .set('Authorization', `Bearer ${tokenOther}`)
        .send({ categoryId: ownerCategoryId, monthlyLimit: 1000 });

      expect(response.body.error).toBe(foreign.body.error);
    });

    it('accepts the own category', async () => {
      await request(app)
        .post('/budgets/')
        .set('Authorization', `Bearer ${tokenOwner}`)
        .send({ categoryId: ownerCategoryId, monthlyLimit: 1000 })
        .expect(201);
    });
  });

  describe('recurring transactions', () => {
    it('refuses creating one with a category that belongs to another user', async () => {
      await request(app)
        .post('/recurring-transactions')
        .set('Authorization', `Bearer ${tokenOther}`)
        .send(recurringBody(ownerCategoryId))
        .expect(404);
    });

    it('refuses moving one to a category that belongs to another user', async () => {
      const own = await request(app)
        .post('/categories/create')
        .set('Authorization', `Bearer ${tokenOther}`)
        .send({ name: 'Categoria do outro' });
      const recurring = await request(app)
        .post('/recurring-transactions')
        .set('Authorization', `Bearer ${tokenOther}`)
        .send(recurringBody(own.body.data.id))
        .expect(201);

      await request(app)
        .put(`/recurring-transactions/${recurring.body.data.id}`)
        .set('Authorization', `Bearer ${tokenOther}`)
        .send({ categoryId: ownerCategoryId })
        .expect(404);
    });
  });
});
