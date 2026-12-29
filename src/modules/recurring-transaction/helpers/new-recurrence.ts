import type { NewRecurringTransaction } from '@infra/db/schema.types';
import { spMidnight, spParts } from '@core/helpers/dates';
import type { CreateRecurringTransactionInput } from '../recurring-transaction.types';
import { advanceSchedule } from './schedule';

export const buildNewRecurrence = (
  userId: string,
  data: CreateRecurringTransactionInput,
  now: Date
): Omit<NewRecurringTransaction, 'id' | 'createdAt' | 'updatedAt'> => {
  // Contrato: dia-semântica → meia-noite SP.
  let startDate = spMidnight(now);
  if (data.startDate != null) startDate = spMidnight(data.startDate);
  const startParts = spParts(startDate);

  // Âncora persistida: sem ela, recorrência mensal criada dia 29-31 derraparia após passar
  // por um mês curto (28/fev viraria a nova âncora), e a anual de 29/02 ficaria em 28/02.
  let dayOfMonth: number | null = null;
  if (data.dayOfMonth != null) dayOfMonth = data.dayOfMonth;
  else if (data.frequency === 'monthly' || data.frequency === 'yearly') dayOfMonth = startParts.day;
  let dayOfWeek: number | null = null;
  if (data.dayOfWeek != null) dayOfWeek = data.dayOfWeek;
  else if (data.frequency === 'weekly') dayOfWeek = startParts.weekday;

  let accountId: string | null = null;
  if (data.accountId != null) accountId = data.accountId;

  let totalInstallments: number | null = null;
  if (data.totalInstallments != null) totalInstallments = data.totalInstallments;

  // Não cria transação: o dinheiro vem do extrato. Ocorrências de hoje ficam para o cron;
  // as anteriores já contam como passadas, mantendo nextExecution e parcelas alinhados.
  const startOfToday = spMidnight(now);
  const { nextExecution, advanced } = advanceSchedule(
    {
      frequency: data.frequency,
      dayOfMonth,
      dayOfWeek,
      nextExecution: startDate,
      totalInstallments,
      executedInstallments: 0,
    },
    new Date(startOfToday.getTime() - 1)
  );

  let description: string | null = null;
  if (data.description != null) description = data.description;

  return {
    userId,
    type: data.type,
    title: data.title,
    amount: data.amount,
    categoryId: data.categoryId,
    accountId,
    frequency: data.frequency,
    dayOfMonth,
    dayOfWeek,
    startDate,
    nextExecution,
    isActive: totalInstallments === null || advanced < totalInstallments,
    description,
    totalInstallments,
    executedInstallments: advanced,
    idempotencyKey: data.idempotencyKey,
    statementKey: data.statementKey,
  };
};
