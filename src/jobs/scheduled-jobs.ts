import { logger } from '@core/lib/logger';
import { SCHEDULED_JOBS } from './scheduled-jobs.constants';
import type { ScheduledJobsResult } from './scheduled-jobs.types';

export const runScheduledJobs = async (): Promise<ScheduledJobsResult> => {
  const failed: string[] = [];

  for (const job of SCHEDULED_JOBS) {
    try {
      await job.run();
    } catch (error) {
      failed.push(job.name);
      logger.error(`[scheduler] ${job.name} error`, error as Error);
    }
  }

  return { failed };
};
