import request from 'supertest';
import { app } from '../../src/server';

interface ICategoryRow {
  id: string;
  name: string;
  isGlobal: boolean;
}

describe('Category listing order', () => {
  let token: string;

  const list = async (query = '') => {
    const response = await request(app)
      .get(`/categories${query}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return response.body.data as ICategoryRow[] | { data: ICategoryRow[] };
  };

  beforeAll(async () => {
    const response = await request(app)
      .post('/auth/sign-up')
      .send({
        name: 'Category order',
        email: `category-order-${Date.now()}@test.com`,
        password: 'password123',
      });
    token = response.body.data.accessToken as string;

    for (const name of ['Zebra', 'Alfa', 'Mango']) {
      await request(app)
        .post('/categories/create')
        .set('Authorization', `Bearer ${token}`)
        .send({ name })
        .expect(200);
    }
  });

  it('returns the personal categories sorted by name', async () => {
    const body = await list();
    const rows = Array.isArray(body) ? body : body.data;

    const personal = rows.filter((row) => !row.isGlobal).map((row) => row.name);

    expect(personal).toEqual(['Alfa', 'Mango', 'Zebra']);
  });

  it('keeps the personal categories in the same order across pages', async () => {
    const rowsOf = async (page: number) => {
      const body = await list(`?page=${page}&limit=2`);
      return Array.isArray(body) ? body : body.data;
    };

    const first = await rowsOf(1);
    const second = await rowsOf(2);

    expect(first.map((row) => row.name)).toEqual(['Alfa', 'Mango']);
    expect(second[0]?.name).toBe('Zebra');
  });
});
