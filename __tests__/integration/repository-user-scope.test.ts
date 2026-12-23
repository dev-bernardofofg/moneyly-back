import request from 'supertest';
import { verifyAccessToken } from '@core/helpers/token';
import { budgetRepository } from '@modules/budget/repositories/budget.repository';
import { categoryRepository } from '@modules/category/repositories/category.repository';
import { goalRepository } from '@modules/goal/repositories/goal.repository';
import { app } from '../../src/server';

const signUp = async (label: string) => {
  const res = await request(app)
    .post('/auth/sign-up')
    .send({
      name: `Scope ${label}`,
      email: `scope-${label}-${Date.now()}@test.com`,
      password: 'password123',
    });
  const token = res.body.data.accessToken as string;
  return { token, userId: verifyAccessToken(token).userId };
};

describe('repository writes are scoped to the owner', () => {
  let owner: { token: string; userId: string };
  let stranger: { token: string; userId: string };
  let categoryId: string;
  let budgetId: string;
  let goalId: string;

  beforeAll(async () => {
    owner = await signUp('owner');
    stranger = await signUp('stranger');

    const category = await request(app)
      .post('/categories/create')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: `Scope Category ${Date.now()}` });
    categoryId = category.body.data.id;

    const budget = await request(app)
      .post('/budgets/')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ categoryId, monthlyLimit: 1000 });
    budgetId = budget.body.data.id;

    const goal = await request(app)
      .post('/goals/')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Scope goal', targetAmount: 10000, targetDate: '2030-06-30' });
    goalId = goal.body.data.id;
  });

  it('does not update or delete a budget of another user', async () => {
    expect(
      await budgetRepository.update(budgetId, stranger.userId, { monthlyLimit: 1 })
    ).toBeNull();
    expect(await budgetRepository.delete(budgetId, stranger.userId)).toBe(false);
    expect(await budgetRepository.findByIdAndUserId(budgetId, owner.userId)).toMatchObject({
      monthlyLimit: 1000,
    });
  });

  it('does not update or delete a goal of another user', async () => {
    expect(await goalRepository.update(goalId, stranger.userId, { title: 'hijack' })).toBeNull();
    expect(await goalRepository.delete(goalId, stranger.userId)).toBe(false);
    expect(await goalRepository.findByIdAndUserId(goalId, owner.userId)).toMatchObject({
      title: 'Scope goal',
    });
  });

  it('does not rename a category of another user', async () => {
    const result = await categoryRepository.update(categoryId, stranger.userId, {
      name: 'hijack',
      userId: stranger.userId,
    });

    expect(result).toBeUndefined();
  });

  it('still updates and deletes for the owner', async () => {
    expect(
      await budgetRepository.update(budgetId, owner.userId, { monthlyLimit: 2000 })
    ).toMatchObject({ monthlyLimit: 2000 });
    expect(await goalRepository.delete(goalId, owner.userId)).toBe(true);
    expect(await budgetRepository.delete(budgetId, owner.userId)).toBe(true);
  });
});
