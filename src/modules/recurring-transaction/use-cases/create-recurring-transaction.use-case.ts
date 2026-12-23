import type { RecurringTransaction } from '@infra/db/schema.types';
import { spMidnight, spParts } from '@core/helpers/dates';
import { resolveAccountId } from '@modules/account/use-cases/account.use-cases';
import { financialPeriodService } from '@modules/financial-period';
import { validateCategoryExistsForUser } from '@modules/transaction/validations/transaction.validation';
import { calcMonthsNeeded } from '../helpers/installments';
import { advanceSchedule } from '../helpers/schedule';
import { recurringTransactionRepository } from '../repositories/recurring-transaction.repository';
import type { CreateRecurringTransactionInput } from '../recurring-transaction.types';

export const createRecurringTransactionUseCase = async (
  userId: string,
  data: CreateRecurringTransactionInput
): Promise<RecurringTransaction> => {
  // Reenvio do mesmo envio: devolve a recorrência criada, sem validar nem estender períodos de novo.
  if (data.idempotencyKey) {
    const replay = await recurringTransactionRepository.findByIdempotencyKey(
      userId,
      data.idempotencyKey
    );
    if (replay) return replay;
  }

  await validateCategoryExistsForUser(data.categoryId, userId);

  // Contrato: dia-semântica → meia-noite SP.
  let startDate = spMidnight(new Date());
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

  if (data.accountId) await resolveAccountId(userId, data.accountId);
  let accountId: string | null = null;
  if (data.accountId != null) accountId = data.accountId;

  let totalInstallments: number | null = null;
  if (data.totalInstallments != null) totalInstallments = data.totalInstallments;

  // Não cria transação: o dinheiro vem do extrato. Ocorrências de hoje ficam para o cron;
  // as anteriores já contam como passadas, mantendo nextExecution e parcelas alinhados.
  const startOfToday = spMidnight(new Date());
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

  const months = calcMonthsNeeded(data.frequency, data.totalInstallments);
  const [recurring] = await Promise.all([
    recurringTransactionRepository.createOnce({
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
    }),
    financialPeriodService.createNextPeriods(userId, months),
  ]);
  if (recurring) return recurring;

  // Dois envios com a mesma chave chegaram juntos e o outro gravou primeiro.
  const winner = await recurringTransactionRepository.findByIdempotencyKey(
    userId,
    data.idempotencyKey!
  );
  if (!winner) throw new Error('Falha ao criar transação recorrente');
  return winner;
};
