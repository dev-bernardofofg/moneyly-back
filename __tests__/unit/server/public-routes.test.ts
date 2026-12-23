import request from 'supertest';
import { env } from '@core/config/env';
import { app } from '../../../src/server';

jest.mock('@core/lib/logger');

describe('routes reachable without an Origin header in production', () => {
  const originalNodeEnv = env.NODE_ENV;

  beforeEach(() => {
    env.NODE_ENV = 'production';
  });

  afterEach(() => {
    env.NODE_ENV = originalNodeEnv;
  });

  it('answers the health check', async () => {
    const res = await request(app).get('/health').expect(200);

    expect(res.body.status).toBe('OK');
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app).get('/api-docs.json').expect(200);

    expect(res.body.openapi).toMatch(/^3\./);
  });

  it('serves the Swagger page', async () => {
    await request(app).get('/api-docs/').expect(200);
  });

  it('still refuses an API route without an Origin', async () => {
    const res = await request(app).get('/transactions').expect(403);

    expect(res.body).toEqual({ success: false, error: 'Origem não permitida' });
  });

  it('refuses an origin that is not in the allow list with 403', async () => {
    const res = await request(app)
      .get('/transactions')
      .set('Origin', 'https://evil.example.com')
      .expect(403);

    expect(res.body.success).toBe(false);
  });
});
