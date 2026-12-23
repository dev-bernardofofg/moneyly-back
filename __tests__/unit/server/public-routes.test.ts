import request from 'supertest';
import { env } from '@core/config/env';
import { app } from '../../../src/server';

jest.mock('@core/lib/logger');

describe('routes reachable without an Origin header in production', () => {
  const originalNodeEnv = env.NODE_ENV;
  const originalOrigins = env.ALLOWED_ORIGINS;

  beforeEach(() => {
    env.NODE_ENV = 'production';
  });

  afterEach(() => {
    env.NODE_ENV = originalNodeEnv;
    env.ALLOWED_ORIGINS = originalOrigins;
    env.API_DOCS_ENABLED = false;
  });

  it('answers the health check', async () => {
    const res = await request(app).get('/health').expect(200);

    expect(res.body.status).toBe('OK');
  });

  it('does not report the environment on the health check', async () => {
    const res = await request(app).get('/health').expect(200);

    expect(res.body).not.toHaveProperty('environment');
  });

  it('keeps the security headers and the rate limit on the health check', async () => {
    const res = await request(app).get('/health').expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });

  it('still sends CORS headers to an allowed origin', async () => {
    env.ALLOWED_ORIGINS = ['https://app.example.com'];

    const res = await request(app).get('/health').set('Origin', 'https://app.example.com');

    expect(res.headers['access-control-allow-origin']).toBe('https://app.example.com');
  });

  it('does not open a POST without an Origin on a public path', async () => {
    await request(app).post('/health').expect(403);
  });

  it('hides the OpenAPI document in production', async () => {
    await request(app).get('/api-docs.json').expect(404);
  });

  it('hides the Swagger page in production', async () => {
    await request(app).get('/api-docs/').expect(404);
  });

  it('serves the OpenAPI document when the docs are enabled', async () => {
    env.API_DOCS_ENABLED = true;

    const res = await request(app).get('/api-docs.json').expect(200);

    expect(res.body.openapi).toMatch(/^3\./);
  });

  it('serves the Swagger page when the docs are enabled', async () => {
    env.API_DOCS_ENABLED = true;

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
