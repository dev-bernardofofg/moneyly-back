import { Router } from 'express';
import {
  getAvailablePeriods,
  getCardBillHistory,
  getCardBills,
  getDashboardOverview,
  getFinancialInsights,
  getForecast,
  getInsightPlaces,
  getMoneyFlow,
} from './overview.controller';
import { authenticateUser } from '@modules/auth';
import { ensurePeriodExists } from '@modules/financial-period';
import { validate } from '@core/middlewares/validate';
import {
  cardBillHistoryQuerySchema,
  forecastQuerySchema,
  getAvailablePeriodsQuerySchema,
  getDashboardOverviewQuerySchema,
  insightPlacesQuerySchema,
} from './schemas/overview.schema';

const OverviewRouter: Router = Router();

OverviewRouter.use(authenticateUser);
OverviewRouter.use(ensurePeriodExists);

OverviewRouter.get(
  '/periods',
  validate({ query: getAvailablePeriodsQuerySchema }),
  getAvailablePeriods
);

OverviewRouter.get(
  '/dashboard',
  validate({ query: getDashboardOverviewQuerySchema }),
  getDashboardOverview
);

OverviewRouter.get('/insights', validate({ query: forecastQuerySchema }), getFinancialInsights);

OverviewRouter.get(
  '/insights/places',
  validate({ query: insightPlacesQuerySchema }),
  getInsightPlaces
);

OverviewRouter.get('/forecast', getForecast);

OverviewRouter.get('/card-bills', validate({ query: forecastQuerySchema }), getCardBills);

OverviewRouter.get(
  '/card-bills/history',
  validate({ query: cardBillHistoryQuerySchema }),
  getCardBillHistory
);

OverviewRouter.get('/money-flow', validate({ query: forecastQuerySchema }), getMoneyFlow);

export { OverviewRouter };
