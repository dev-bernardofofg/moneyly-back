import express from 'express';
import request from 'supertest';
import { noStore } from '@core/middlewares/no-store';

describe('noStore', () => {
  const app = express();
  app.use(noStore);
  app.get('/json', (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/export.csv', (_req, res) => {
    res.setHeader('Content-Disposition', 'attachment; filename="export.csv"');
    res.type('text/csv').send('a,b');
  });
  app.get('/missing-handler-error', () => {
    throw new Error('boom');
  });

  it('forbids the browser cache on JSON responses', async () => {
    const response = await request(app).get('/json');

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('forbids the browser cache on the CSV export', async () => {
    const response = await request(app).get('/export.csv');

    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('keeps the header on error responses', async () => {
    const response = await request(app).get('/missing-handler-error');

    expect(response.status).toBe(500);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('keeps the header on a route that does not exist', async () => {
    const response = await request(app).get('/nothing');

    expect(response.status).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
