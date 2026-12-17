import { NextFunction, Response } from 'express';
import { logger } from '@core/lib/logger';
import { financialPeriodService } from '../financial-period.service';
import type { AuthenticatedRequest } from '@modules/auth/auth.types';

// Abre o período no primeiro acesso e estende o aberto quando a data prevista venceu.
export const ensurePeriodExists = async (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return next();
    }

    await financialPeriodService.ensureCurrentPeriodExists(userId);

    next();
  } catch (error) {
    logger.warn('ensurePeriodExists failed silently', { error });
    next();
  }
};
