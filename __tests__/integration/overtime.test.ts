/**
 * Integration tests for companies and overtime (no automatic transactions)
 */

import request from 'supertest';
import { app } from '../../src/server';
import { currentPeriodAnchor, plusHours } from '../setup/period-anchor';

async function signUp(label: string) {
  const res = await request(app)
    .post('/auth/sign-up')
    .send({
      name: `Overtime ${label}`,
      email: `overtime-${label}-${Date.now()}@test.com`,
      password: 'password123',
    });
  return res.body.data.accessToken as string;
}

async function listTransactions(token: string) {
  const res = await request(app)
    .get('/transactions/')
    .set('Authorization', `Bearer ${token}`)
    .query({ page: 1, limit: 100 })
    .expect(200);
  return res.body.data as Array<{ id: string; amount: string | number; type: string }>;
}

async function listOvertime(token: string) {
  const res = await request(app)
    .get('/overtime')
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  return res.body.data as Array<{ id: string; transactionId: string | null; amount: string }>;
}

describe('Company Endpoints', () => {
  let token: string;
  let otherToken: string;
  let companyId: string;

  beforeAll(async () => {
    token = await signUp('company');
    otherToken = await signUp('company-other');
  });

  it('requires authentication', async () => {
    await request(app).get('/companies').expect(401);
    await request(app).post('/companies').send({ name: 'X', hourlyRate: 10 }).expect(401);
  });

  it('creates a company', async () => {
    const res = await request(app)
      .post('/companies')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Acme', hourlyRate: 50 })
      .expect(201);

    expect(res.body.data).toMatchObject({ name: 'Acme', isActive: true });
    expect(Number(res.body.data.hourlyRate)).toBe(50);
    companyId = res.body.data.id;
  });

  it('rejects a non-positive hourly rate', async () => {
    await request(app)
      .post('/companies')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Free', hourlyRate: 0 })
      .expect(400);
  });

  it('lists only the owner companies', async () => {
    const own = await request(app)
      .get('/companies')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(own.body.data.map((c: { id: string }) => c.id)).toContain(companyId);

    const other = await request(app)
      .get('/companies')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(other.body.data).toEqual([]);
  });

  it('updates a company', async () => {
    const res = await request(app)
      .put(`/companies/${companyId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Acme Ltda', hourlyRate: 60 })
      .expect(200);

    expect(res.body.data.name).toBe('Acme Ltda');
    expect(Number(res.body.data.hourlyRate)).toBe(60);
  });

  it('does not let another user update the company', async () => {
    await request(app)
      .put(`/companies/${companyId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ name: 'Hijack' })
      .expect(404);
  });

  it('soft deletes a company and hides it from the list', async () => {
    await request(app)
      .delete(`/companies/${companyId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const res = await request(app)
      .get('/companies')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.data.map((c: { id: string }) => c.id)).not.toContain(companyId);
  });
});

describe('Overtime Endpoints', () => {
  let token: string;
  let otherToken: string;
  let companyId: string;
  let anchor: Date;

  beforeAll(async () => {
    token = await signUp('records');
    anchor = await currentPeriodAnchor(app, token);
    otherToken = await signUp('records-other');

    const company = await request(app)
      .post('/companies')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Overtime Co', hourlyRate: 50 });
    companyId = company.body.data.id;
  });

  // Registros da mesma empresa não podem se sobrepor: cada um usa a sua, no mesmo horário.
  let companyCount = 0;
  async function createOvertime(hours: number) {
    companyCount += 1;
    const company = await request(app)
      .post('/companies')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: `Overtime Co ${companyCount}`, hourlyRate: 50 })
      .expect(201);
    const res = await request(app)
      .post('/overtime')
      .set('Authorization', `Bearer ${token}`)
      .send({
        companyId: company.body.data.id,
        startTime: anchor.toISOString(),
        endTime: plusHours(anchor, hours),
      })
      .expect(201);
    return res.body.data as { id: string; transactionId: string | null; amount: string };
  }

  it('requires authentication', async () => {
    await request(app).get('/overtime').expect(401);
    await request(app).post('/overtime').send({}).expect(401);
  });

  it('rejects a start time in the future', async () => {
    await request(app)
      .post('/overtime')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyId, startTime: plusHours(new Date(), 2), endTime: plusHours(new Date(), 3) })
      .expect(400);
  });

  it('creates a record without creating a transaction', async () => {
    const before = await listTransactions(token);
    const record = await createOvertime(1);

    expect(Number(record.amount)).toBe(50);
    expect(record.transactionId).toBeNull();
    expect(await listTransactions(token)).toHaveLength(before.length);
  });

  it('lists the created record', async () => {
    const records = await listOvertime(token);
    expect(records.length).toBeGreaterThan(0);

    const otherRecords = await listOvertime(otherToken);
    expect(otherRecords).toEqual([]);
  });

  it('recalculates the amount on update without creating a transaction', async () => {
    const record = await createOvertime(1);
    const before = await listTransactions(token);

    const res = await request(app)
      .put(`/overtime/${record.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ endTime: plusHours(anchor, 2) })
      .expect(200);
    expect(Number(res.body.data.amount)).toBe(100);
    expect(await listTransactions(token)).toHaveLength(before.length);
  });

  it('does not let another user update or delete the record', async () => {
    const record = await createOvertime(1);

    await request(app)
      .put(`/overtime/${record.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ description: 'hijack' })
      .expect(404);
    await request(app)
      .delete(`/overtime/${record.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
  });

  it('deletes the record', async () => {
    const record = await createOvertime(1);

    await request(app)
      .delete(`/overtime/${record.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect((await listOvertime(token)).map((r) => r.id)).not.toContain(record.id);
  });

  it('refuses a record that overlaps another one of the same company', async () => {
    const send = (startTime: string, endTime: string) =>
      request(app)
        .post('/overtime')
        .set('Authorization', `Bearer ${token}`)
        .send({ companyId, startTime, endTime });
    await send(anchor.toISOString(), plusHours(anchor, 2)).expect(201);

    await send(plusHours(anchor, 1), plusHours(anchor, 3)).expect(409);
    await send(plusHours(anchor, 2), plusHours(anchor, 3)).expect(201);
  });

  it('splits shifts with the same start across pages without repeating or losing any', async () => {
    const owner = await signUp('page-order');
    const ids: string[] = [];
    for (const name of ['Alfa', 'Beta', 'Gama', 'Delta', 'Epsilon', 'Zeta']) {
      const company = await request(app)
        .post('/companies')
        .set('Authorization', `Bearer ${owner}`)
        .send({ name, hourlyRate: 50 })
        .expect(201);
      const record = await request(app)
        .post('/overtime')
        .set('Authorization', `Bearer ${owner}`)
        .send({
          companyId: company.body.data.id,
          startTime: anchor.toISOString(),
          endTime: plusHours(anchor, 1),
        })
        .expect(201);
      ids.push(record.body.data.id);
    }

    const listed: string[] = [];
    for (const page of [1, 2, 3]) {
      const res = await request(app)
        .get('/overtime')
        .set('Authorization', `Bearer ${owner}`)
        .query({ page, limit: 2 })
        .expect(200);
      listed.push(...res.body.data.map((record: { id: string }) => record.id));
    }

    expect(listed).toEqual([...ids].sort().reverse());
  });

  it('refuses a shift longer than 24 hours', async () => {
    await request(app)
      .post('/overtime')
      .set('Authorization', `Bearer ${token}`)
      .send({ companyId, startTime: anchor.toISOString(), endTime: plusHours(anchor, 30) })
      .expect(400);
  });

  it('exports the month with total hours and amount described', async () => {
    await createOvertime(1.5);
    const month = anchor.getUTCMonth() + 1;
    const year = anchor.getUTCFullYear();

    const res = await request(app)
      .get('/overtime/export')
      .set('Authorization', `Bearer ${token}`)
      .query({ month, year })
      .expect(200);

    const lines = (res.text as string).replace(/^\uFEFF/, '').split('\r\n');
    const cells = (line: string) => line.split(';').map((cell) => cell.replace(/^"|"$/g, ''));
    const blank = lines.indexOf('');
    const rows = lines.slice(1, blank).map(cells);
    const toNumber = (value: string) => Number(value.replace(/\./g, '').replace(',', '.'));
    const summary = Object.fromEntries(
      lines
        .slice(blank + 1)
        .map(cells)
        .map((c) => [c[0], c.slice(1)])
    );

    expect(summary['Resumo']![0]).toMatch(/\/\d{4}$/);
    expect(Number(summary['Registros']![0])).toBe(rows.length);
    expect(toNumber(summary['Total de horas']![0]!)).toBeCloseTo(
      rows.reduce((total, row) => total + toNumber(row[4]!), 0)
    );
    expect(summary['Total de horas']![1]).toMatch(/^\d+h( \d{2}min)?$/);
    expect(toNumber(summary['Valor total (R$)']![0]!)).toBeCloseTo(
      rows.reduce((total, row) => total + toNumber(row[5]!), 0)
    );
  });
});
