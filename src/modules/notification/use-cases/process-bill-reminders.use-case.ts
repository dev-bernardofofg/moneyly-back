import { DAY_MS } from '@core/helpers/dates.constants';
import { formatCents } from '@core/helpers/amount';
import { formatBrazilianDate, formatIsoDateSaoPaulo } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import {
  getOccurrenceKey,
  materializedOccurrenceKeys,
  recurringTransactionRepository,
} from '@modules/recurring-transaction';
// Import direto: o índice de transaction importa notification.
import { transactionRepository } from '@modules/transaction/repositories/transaction.repository';
import { REMINDER_WINDOW_DAYS } from '../notification.constants';
import { dispatchNotification } from './dispatch-notification.use-case';

/**
 * Gera lembretes de contas a vencer: despesas recorrentes ativas com
 * nextExecution nos próximos REMINDER_WINDOW_DAYS dias (idempotente via dedupeKey).
 * Quando a recorrente executa, nextExecution avança e a próxima ocorrência
 * gera um dedupeKey novo naturalmente.
 */
export const processBillReminders = async (): Promise<void> => {
  const now = new Date();
  const until = new Date(now.getTime() + REMINDER_WINDOW_DAYS * DAY_MS);

  const upcoming = await recurringTransactionRepository.findUpcomingExpenses(now, until);

  for (const recurring of upcoming) {
    try {
      const linked = await transactionRepository.findByRecurringTransactionId(
        recurring.id,
        recurring.userId
      );
      const paidOccurrences = materializedOccurrenceKeys(linked, [recurring]);
      if (paidOccurrences.has(getOccurrenceKey(recurring.id, recurring.nextExecution))) continue;

      const dedupeKey = `bill:${recurring.id}:${formatIsoDateSaoPaulo(recurring.nextExecution)}`;

      const daysUntil = Math.max(
        1,
        Math.ceil((recurring.nextExecution.getTime() - now.getTime()) / DAY_MS)
      );
      const dayLabel = daysUntil === 1 ? 'dia' : 'dias';

      await dispatchNotification({
        userId: recurring.userId,
        type: 'bill_reminder',
        severity: 'info',
        title: `Conta a vencer: ${recurring.title}`,
        message: `${recurring.title} de R$ ${formatCents(recurring.amount)} vence em ${daysUntil} ${dayLabel} (${formatBrazilianDate(recurring.nextExecution)}).`,
        relatedId: recurring.id,
        periodId: null,
        dedupeKey,
        isRead: false,
      });
    } catch (error) {
      logger.error(`[notifications] bill reminder failed for ${recurring.id}`, error as Error);
    }
  }
};
