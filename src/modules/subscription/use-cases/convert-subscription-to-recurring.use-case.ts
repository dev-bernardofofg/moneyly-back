import type { RecurringTransaction } from '@infra/db/schema.types';
import { spMidnight, spParts } from '@core/helpers/dates';
import {
  createRecurringTransactionUseCase,
  recurringTransactionRepository,
} from '@modules/recurring-transaction';
import { ConflictError } from '@core/errors';
import { addCadence, normalizeTitle } from '../helpers/subscription-detector';
import type { ConvertSubscriptionInput } from '../subscription.types';

export const convertSubscriptionToRecurringUseCase = async (
  userId: string,
  input: ConvertSubscriptionInput
): Promise<RecurringTransaction> => {
  const normalized = normalizeTitle(input.title);
  const activeRecurring = await recurringTransactionRepository.findByUserId(userId);
  const duplicate = activeRecurring.some((r) => normalizeTitle(r.title) === normalized);
  if (duplicate) {
    throw new ConflictError('Já existe uma transação recorrente ativa com este título.');
  }

  // startDate ≤ hoje faria createRecurringTransactionUseCase lançar a despesa
  // de novo (a última cobrança real já está em transactions) → avançar até
  // ser estritamente futura, comparando dias no calendário SP.
  const today = spMidnight(new Date());
  let startDate = spMidnight(input.nextEstimatedDate);
  while (startDate.getTime() <= today.getTime()) {
    startDate = addCadence(startDate, input.cadence);
  }

  const startParts = spParts(startDate);

  return createRecurringTransactionUseCase(userId, {
    type: 'expense',
    title: input.title,
    amount: input.amount,
    categoryId: input.categoryId,
    frequency: input.cadence,
    dayOfMonth: input.cadence === 'monthly' ? startParts.day : undefined,
    dayOfWeek: input.cadence === 'weekly' ? startParts.weekday : undefined,
    description: input.description,
    startDate,
  });
};
