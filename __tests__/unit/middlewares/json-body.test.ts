import express from 'express';
import request from 'supertest';
import { jsonBody } from '@core/middlewares/json-body';

const buildApp = () => {
  const app = express();
  app.use(jsonBody);
  app.post('*', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.use(
    (error: { status?: number }, _req: express.Request, res: express.Response, _next: unknown) => {
      res.status(error.status === undefined ? 500 : error.status).json({ ok: false });
    }
  );
  return app;
};

const bodyOfSize = (bytes: number) => ({ file: 'a'.repeat(bytes) });

describe('jsonBody', () => {
  it('rejects a large body on a regular route', async () => {
    await request(buildApp()).post('/transactions/create').send(bodyOfSize(200_000)).expect(413);
  });

  it('accepts a regular body under the default limit', async () => {
    await request(buildApp()).post('/transactions/create').send(bodyOfSize(50_000)).expect(200);
  });

  it.each(['/transactions/import', '/transactions/import/preview'])(
    'accepts a large body on %s',
    async (path) => {
      await request(buildApp()).post(path).send(bodyOfSize(2_000_000)).expect(200);
    }
  );

  it('does not extend the import limit to other transaction paths', async () => {
    await request(buildApp()).post('/transactions/important').send(bodyOfSize(200_000)).expect(413);
  });
});
