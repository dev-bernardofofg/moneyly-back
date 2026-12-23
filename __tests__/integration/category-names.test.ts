import request from 'supertest';
import { app } from '../../src/server';

describe('Category name uniqueness', () => {
  let tokenA: string;
  let tokenB: string;

  const signUp = async (label: string) => {
    const response = await request(app)
      .post('/auth/sign-up')
      .send({
        name: `Category names ${label}`,
        email: `category-names-${label}${Date.now()}@test.com`,
        password: 'password123',
      });
    return response.body.data.accessToken as string;
  };

  const create = (token: string, name: string) =>
    request(app).post('/categories/create').set('Authorization', `Bearer ${token}`).send({ name });

  const rename = (token: string, id: string, name: string) =>
    request(app)
      .put(`/categories/update/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name });

  beforeAll(async () => {
    tokenA = await signUp('a');
    tokenB = await signUp('b');
  });

  it('lets two users own a category with the same name', async () => {
    await create(tokenA, 'Pets compartilhado').expect(201);

    await create(tokenB, 'Pets compartilhado').expect(201);
  });

  it('lets a user rename a category to a name another user already has', async () => {
    await create(tokenA, 'Saúde A').expect(201);
    const own = await create(tokenB, 'Saúde B').expect(201);

    await rename(tokenB, own.body.data.id, 'Saúde A').expect(200);
  });

  it('refuses a duplicate name for the same user, ignoring case', async () => {
    await create(tokenA, 'Viagens').expect(201);

    await create(tokenA, 'VIAGENS').expect(400);
  });

  it('refuses renaming to the name of another own category', async () => {
    await create(tokenA, 'Lazer fixo').expect(201);
    const other = await create(tokenA, 'Lazer outro').expect(201);

    await rename(tokenA, other.body.data.id, 'lazer fixo').expect(400);
  });

  it('lets a user change only the case of their own category name', async () => {
    const own = await create(tokenA, 'estudos').expect(201);

    await rename(tokenA, own.body.data.id, 'Estudos').expect(200);
  });

  it('refuses a name that matches a global category visible to the user', async () => {
    const list = await request(app)
      .get('/categories/')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const global = list.body.data.find((category: { isGlobal: boolean }) => category.isGlobal);
    expect(global).toBeDefined();

    await create(tokenA, global.name).expect(400);
  });
});
