import { Router } from 'express';
import {
  adjustFinancialPeriodExpectedEnd,
  closeFinancialPeriod,
  getFinancialPeriodById,
  getFinancialPeriods,
  getMe,
  reopenFinancialPeriod,
  startFinancialPeriod,
  updateFinancialPeriod,
  updateIncomeAndPeriod,
} from './user.controller';
import { authenticateUser } from '@modules/auth/middlewares/auth';
import { validateBody, validateParams } from '@core/middlewares/validate';
import {
  adjustExpectedEndSchema,
  closeFinancialPeriodSchema,
  periodIdParamSchema,
  startFinancialPeriodSchema,
  updateFinancialPeriodSchema,
  updateIncomeAndPeriodSchema,
} from './schemas/user.schema';

const UserRouters: Router = Router();

// Rotas de perfil do usuário
UserRouters.get('/me', authenticateUser, getMe);

// Rotas de configuração financeira
UserRouters.put(
  '/financial-period',
  authenticateUser,
  validateBody(updateFinancialPeriodSchema),
  updateFinancialPeriod
);

UserRouters.put(
  '/income-and-period',
  authenticateUser,
  validateBody(updateIncomeAndPeriodSchema),
  updateIncomeAndPeriod
);

UserRouters.get('/financial-periods', authenticateUser, getFinancialPeriods);

UserRouters.post(
  '/financial-periods/start',
  authenticateUser,
  validateBody(startFinancialPeriodSchema),
  startFinancialPeriod
);

UserRouters.post(
  '/financial-periods/close',
  authenticateUser,
  validateBody(closeFinancialPeriodSchema),
  closeFinancialPeriod
);

UserRouters.patch(
  '/financial-periods/open',
  authenticateUser,
  validateBody(adjustExpectedEndSchema),
  adjustFinancialPeriodExpectedEnd
);

UserRouters.post('/financial-periods/reopen', authenticateUser, reopenFinancialPeriod);

UserRouters.get(
  '/financial-periods/:periodId',
  authenticateUser,
  validateParams(periodIdParamSchema),
  getFinancialPeriodById
);

export { UserRouters };
