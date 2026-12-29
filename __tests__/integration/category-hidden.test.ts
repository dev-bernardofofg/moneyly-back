import request from 'supertest';
import { app } from '../../src/server';

interface IListedCategory {
  id: string;
  name: string;
  isGlobal: boolean;
}

describe('Hidden categories', () => {
  let tokenA: string;
  let tokenB: string;

  const signUp = async (label: string) => {
    const response = await request(app)
      .post('/auth/sign-up')
      .send({
        name: `Hidden categories ${label}`,
        email: `category-hidden-${label}${Date.now()}@test.com`,
        password: 'password123',
      });
    return response.body.data.accessToken as string;
  };

  const visible = async (token: string): Promise<IListedCategory[]> => {
    const response = await request(app)
      .get('/categories/')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return response.body.data;
  };

  const hidden = async (token: string): Promise<IListedCategory[]> => {
    const response = await request(app)
      .get('/categories/hidden')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return response.body.data;
  };

  const hide = (token: string, id: string) =>
    request(app).delete(`/categories/delete/${id}`).set('Authorization', `Bearer ${token}`);

  const show = (token: string, id: string) =>
    request(app).put(`/categories/show/${id}`).set('Authorization', `Bearer ${token}`);

  const create = (token: string, name: string) =>
    request(app).post('/categories/create').set('Authorization', `Bearer ${token}`).send({ name });

  const firstGlobal = async (token: string) => {
    const global = (await visible(token)).find((category) => category.isGlobal);
    if (!global) throw new Error('No global category seeded');
    return global;
  };

  beforeAll(async () => {
    tokenA = await signUp('a');
    tokenB = await signUp('b');
  });

  // Cada teste esconde o que precisa e devolve ao final, para não depender da ordem
  afterEach(async () => {
    for (const token of [tokenA, tokenB]) {
      for (const category of await hidden(token)) await show(token, category.id).expect(200);
    }
  });

  it('lists a global category after it is hidden', async () => {
    const global = await firstGlobal(tokenA);

    await hide(tokenA, global.id).expect(200);

    const list = await hidden(tokenA);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: global.id, name: global.name, isGlobal: true });
    expect((await visible(tokenA)).map((category) => category.id)).not.toContain(global.id);
  });

  it('brings it back', async () => {
    const global = await firstGlobal(tokenA);
    await hide(tokenA, global.id).expect(200);

    const response = await show(tokenA, global.id).expect(200);

    expect(response.body.data).toMatchObject({ id: global.id, name: global.name });
    expect(await hidden(tokenA)).toEqual([]);
    expect((await visible(tokenA)).map((category) => category.id)).toContain(global.id);
  });

  it('answers 404 for an own category', async () => {
    const own = await create(tokenA, 'Categoria própria oculta').expect(200);

    const response = await show(tokenA, own.body.data.id).expect(404);

    expect(response.body.error).toBe('Categoria não encontrada');
  });

  it('is idempotent for a visible one', async () => {
    const global = await firstGlobal(tokenA);

    await show(tokenA, global.id).expect(200);
    const response = await show(tokenA, global.id).expect(200);

    expect(response.body.data).toMatchObject({ id: global.id, name: global.name });
    expect((await visible(tokenA)).map((category) => category.id)).toContain(global.id);
  });

  it('can be hidden and shown twice', async () => {
    const global = await firstGlobal(tokenA);

    for (let round = 0; round < 2; round += 1) {
      await hide(tokenA, global.id).expect(200);
      expect(await hidden(tokenA)).toHaveLength(1);
      await show(tokenA, global.id).expect(200);
      expect(await hidden(tokenA)).toEqual([]);
    }
  });

  // Salário vem antes de Lazer no seed: sem o orderBy a lista sairia invertida
  it('lists the hidden ones by name', async () => {
    const list = await visible(tokenA);
    for (const name of ['Salário', 'Lazer']) {
      const category = list.find((item) => item.name === name);
      if (!category) throw new Error(`${name} not seeded`);
      await hide(tokenA, category.id).expect(200);
    }

    expect((await hidden(tokenA)).map((category) => category.name)).toEqual(['Lazer', 'Salário']);
  });

  it('does not show what another user hid', async () => {
    const global = await firstGlobal(tokenA);
    await hide(tokenA, global.id).expect(200);

    expect(await hidden(tokenB)).toEqual([]);
    await show(tokenB, global.id).expect(200);
    expect(await hidden(tokenA)).toHaveLength(1);
  });

  it('refuses the name of a hidden category', async () => {
    const leisure = (await visible(tokenA)).find((category) => category.name === 'Lazer');
    if (!leisure) throw new Error('Lazer not seeded');
    await hide(tokenA, leisure.id).expect(200);

    const response = await create(tokenA, 'LAZER').expect(400);

    expect(response.body.error).toBe('Já existe Lazer nas ocultas.');
    expect(await visible(tokenA)).not.toContainEqual(expect.objectContaining({ name: 'LAZER' }));
  });

  it('refuses to rename an own category to a hidden name', async () => {
    const leisure = (await visible(tokenA)).find((category) => category.name === 'Lazer');
    if (!leisure) throw new Error('Lazer not seeded');
    const own = await create(tokenA, 'Categoria para renomear').expect(200);
    await hide(tokenA, leisure.id).expect(200);

    const response = await request(app)
      .put(`/categories/update/${own.body.data.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'lazer' })
      .expect(400);

    expect(response.body.error).toBe('Já existe Lazer nas ocultas.');
  });

  const twoGlobals = async (token: string) => {
    const [current, other] = (await visible(token)).filter((category) => category.isGlobal);
    if (!current || !other) throw new Error('Two global categories are needed');
    return { current, other };
  };

  it('saves an entry that keeps its hidden category and refuses another hidden one', async () => {
    const { current, other } = await twoGlobals(tokenA);
    const auth = { Authorization: `Bearer ${tokenA}` };
    const created = await request(app)
      .post('/transactions/create')
      .set(auth)
      .send({ type: 'expense', title: 'Cinema', amount: 4000, category: current.id })
      .expect(201);
    const url = `/transactions/${created.body.data.id}`;
    await hide(tokenA, current.id).expect(200);
    await hide(tokenA, other.id).expect(200);

    const kept = await request(app)
      .put(url)
      .set(auth)
      .send({ title: 'Teatro', category: current.id })
      .expect(200);

    expect(kept.body.data).toMatchObject({ title: 'Teatro', categoryId: current.id });

    const refused = await request(app).put(url).set(auth).send({ category: other.id }).expect(404);

    expect(refused.body.error).toBe('Categoria não encontrada ou não pertence ao usuário');
  });

  it('saves a recurrence that keeps its hidden category and refuses another hidden one', async () => {
    const { current, other } = await twoGlobals(tokenA);
    const auth = { Authorization: `Bearer ${tokenA}` };
    const created = await request(app)
      .post('/recurring-transactions')
      .set(auth)
      .send({
        type: 'expense',
        title: 'Academia',
        amount: 9000,
        categoryId: current.id,
        frequency: 'monthly',
        dayOfMonth: 10,
      })
      .expect(201);
    const url = `/recurring-transactions/${created.body.data.id}`;
    await hide(tokenA, current.id).expect(200);
    await hide(tokenA, other.id).expect(200);

    const kept = await request(app)
      .put(url)
      .set(auth)
      .send({ title: 'Natação', categoryId: current.id })
      .expect(200);

    expect(kept.body.data).toMatchObject({ title: 'Natação', categoryId: current.id });

    const refused = await request(app)
      .put(url)
      .set(auth)
      .send({ categoryId: other.id })
      .expect(404);

    expect(refused.body.error).toBe('Categoria não encontrada ou não pertence ao usuário');
  });
});
