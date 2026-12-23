import express from 'express';
import request from 'supertest';
import {
  googleRateLimit,
  refreshRateLimit,
  signInIpRateLimit,
  signInRateLimit,
  signUpRateLimit,
} from '@core/middlewares/security';

const buildApp = () => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post('/sign-in', signInIpRateLimit, signInRateLimit, (req, res) => {
    if (req.body.password === 'right') return res.status(200).json({ data: 'ok' });
    return res.status(401).json({ success: false, error: 'Credenciais inválidas' });
  });
  app.post('/sign-up', signUpRateLimit, (_req, res) => res.status(201).json({ data: 'ok' }));
  app.post('/google', googleRateLimit, (_req, res) => res.status(200).json({ data: 'ok' }));
  app.post('/refresh', refreshRateLimit, (_req, res) => res.status(200).json({ data: 'ok' }));
  return app;
};

const attempt = async (
  app: express.Express,
  path: string,
  ip: string,
  body: Record<string, string> = {}
) => request(app).post(path).set('X-Forwarded-For', ip).send(body);

const attemptMany = async (
  app: express.Express,
  path: string,
  ip: string,
  times: number,
  body: Record<string, string> = {}
) => {
  let last = await attempt(app, path, ip, body);
  for (let i = 1; i < times; i += 1) last = await attempt(app, path, ip, body);
  return last;
};

describe('auth rate limits', () => {
  const app = buildApp();

  it('answers 429 inside the error envelope once a sign-in key is exhausted', async () => {
    const body = { email: 'a@example.com', password: 'wrong' };

    const lastAllowed = await attemptMany(app, '/sign-in', '10.0.0.1', 10, body);
    const blocked = await attempt(app, '/sign-in', '10.0.0.1', body);

    expect(lastAllowed.status).toBe(401);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      error: 'Muitas tentativas de login. Tente novamente em 15 minutos.',
    });
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('counts failures per email, so another account on the same IP is not blocked', async () => {
    await attemptMany(app, '/sign-in', '10.0.0.2', 11, { email: 'b@example.com', password: 'x' });

    const other = await attempt(app, '/sign-in', '10.0.0.2', {
      email: 'c@example.com',
      password: 'x',
    });

    expect(other.status).toBe(401);
  });

  it('treats the same email in another letter case as the same account', async () => {
    await attemptMany(app, '/sign-in', '10.0.0.3', 10, { email: 'd@example.com', password: 'x' });

    const blocked = await attempt(app, '/sign-in', '10.0.0.3', {
      email: 'D@Example.com',
      password: 'x',
    });

    expect(blocked.status).toBe(429);
  });

  it('does not count successful sign-ins', async () => {
    await attemptMany(app, '/sign-in', '10.0.0.4', 15, {
      email: 'e@example.com',
      password: 'right',
    });

    const next = await attempt(app, '/sign-in', '10.0.0.4', {
      email: 'e@example.com',
      password: 'x',
    });

    expect(next.status).toBe(401);
  });

  it('keeps each auth route on its own counter', async () => {
    await attemptMany(app, '/sign-in', '10.0.0.5', 11, { email: 'f@example.com', password: 'x' });

    const signUp = await attempt(app, '/sign-up', '10.0.0.5');
    const google = await attempt(app, '/google', '10.0.0.5');
    const refresh = await attempt(app, '/refresh', '10.0.0.5');

    expect([signUp.status, google.status, refresh.status]).toEqual([201, 200, 200]);
  });

  it('lets a refresh burst through that would block sign-in', async () => {
    const last = await attemptMany(app, '/refresh', '10.0.0.6', 25);

    expect(last.status).toBe(200);
  });

  it('still blocks a refresh flood', async () => {
    const last = await attemptMany(app, '/refresh', '10.0.0.7', 31);

    expect(last.status).toBe(429);
  });

  it('caps one IP across many emails', async () => {
    let last = await attempt(app, '/sign-in', '10.0.1.1', {
      email: 'u0@example.com',
      password: 'x',
    });
    for (let i = 1; i <= 100; i += 1) {
      last = await attempt(app, '/sign-in', '10.0.1.1', {
        email: `u${i}@example.com`,
        password: 'x',
      });
    }

    expect(last.status).toBe(429);
  });

  it('keys on a bounded part of the email', async () => {
    const longEmail = (suffix: string) => `${'a'.repeat(150)}${suffix}@example.com`;
    await attemptMany(app, '/sign-in', '10.0.1.2', 10, { email: longEmail('1'), password: 'x' });

    const blocked = await attempt(app, '/sign-in', '10.0.1.2', {
      email: longEmail('2'),
      password: 'x',
    });

    expect(blocked.status).toBe(429);
  });
});
