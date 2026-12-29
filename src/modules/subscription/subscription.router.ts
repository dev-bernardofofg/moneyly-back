import { Router } from 'express';
import { validate } from '@core/middlewares/validate';
import { authenticateUser } from '@modules/auth';
import { ensurePeriodExists } from '@modules/financial-period';
import { fromSubscriptionSchema, fromSuggestionsSchema } from '@modules/recurring-transaction';
import {
  createRecurringFromSubscription,
  createRecurringFromSuggestions,
  getRecurringSuggestions,
  getSubscriptions,
} from './subscription.controller';

const SubscriptionRouter: Router = Router();

// Router montado na raiz, porque os paths públicos vivem sob /transactions e
// /recurring-transactions. Middleware vai por rota: um .use() aqui rodaria em toda requisição.
SubscriptionRouter.get(
  '/transactions/subscriptions',
  authenticateUser,
  ensurePeriodExists,
  getSubscriptions
);

SubscriptionRouter.post(
  '/recurring-transactions/from-subscription',
  authenticateUser,
  validate({ body: fromSubscriptionSchema }),
  createRecurringFromSubscription
);

SubscriptionRouter.get(
  '/recurring-transactions/suggestions',
  authenticateUser,
  getRecurringSuggestions
);

SubscriptionRouter.post(
  '/recurring-transactions/from-suggestions',
  authenticateUser,
  validate({ body: fromSuggestionsSchema }),
  createRecurringFromSuggestions
);

export { SubscriptionRouter };
