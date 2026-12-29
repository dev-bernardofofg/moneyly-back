import { ResponseHandler } from '@core/helpers/response-handler';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth';
import { convertSubscriptionToRecurringUseCase } from './use-cases/convert-subscription-to-recurring.use-case';
import { createFromSuggestionsUseCase } from './use-cases/create-from-suggestions.use-case';
import { detectSubscriptionsUseCase } from './use-cases/detect-subscriptions.use-case';
import { listRecurringSuggestionsUseCase } from './use-cases/list-recurring-suggestions.use-case';

export const getSubscriptions = asyncHandler<AuthRequest>(async (req, res) => {
  const candidates = await detectSubscriptionsUseCase(req.user.id);
  return ResponseHandler.success(res, candidates, 'Possíveis assinaturas detectadas');
});

export const createRecurringFromSubscription = asyncHandler<AuthRequest>(async (req, res) => {
  const { title, amount, categoryId, cadence, nextEstimatedDate, description, idempotencyKey } =
    req.body;
  const recurring = await convertSubscriptionToRecurringUseCase(req.user.id, {
    title,
    amount,
    categoryId,
    cadence,
    nextEstimatedDate,
    description,
    idempotencyKey,
  });
  return ResponseHandler.created(
    res,
    recurring,
    'Assinatura convertida em transação recorrente com sucesso'
  );
});

export const getRecurringSuggestions = asyncHandler<AuthRequest>(async (req, res) => {
  const suggestions = await listRecurringSuggestionsUseCase(req.user.id);
  return ResponseHandler.success(res, suggestions, 'Sugestões de recorrentes detectadas');
});

export const createRecurringFromSuggestions = asyncHandler<AuthRequest>(async (req, res) => {
  const recurrences = await createFromSuggestionsUseCase(req.user.id, req.body.items);
  return ResponseHandler.created(res, recurrences, 'Transações recorrentes criadas com sucesso');
});
