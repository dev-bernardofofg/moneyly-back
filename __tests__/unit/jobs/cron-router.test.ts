import express from 'express';
import request from 'supertest';
import { env } from '@core/config/env';
import { logger } from '@core/lib/logger';
import { CronRouter } from '../../../src/jobs/cron.router';

jest.mock('@core/lib/logger');
jest.mock('../../../src/jobs/scheduled-jobs', () => ({
  runScheduledJobs: jest.fn().mockResolvedValue({ failed: [] }),
}));

const buildApp = () => {
  const app = express();
  app.use('/internal/cron', CronRouter);
  return app;
};

describe('cron router without a configured secret', () => {
  const original = env.CRON_SECRET;

  afterEach(() => {
    env.CRON_SECRET = original;
    jest.clearAllMocks();
  });

  it('answers 401 and logs why, so the silent failure shows up in the logs', async () => {
    env.CRON_SECRET = '';

    await request(buildApp()).get('/internal/cron/daily').expect(401);

    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('CRON_SECRET'));
  });

  it('does not log when the secret exists and the request is merely wrong', async () => {
    env.CRON_SECRET = 'secret-for-test';

    await request(buildApp())
      .get('/internal/cron/daily')
      .set('Authorization', 'Bearer other')
      .expect(401);

    expect(logger.error).not.toHaveBeenCalled();
  });
});
