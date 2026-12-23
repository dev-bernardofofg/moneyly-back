import { DAY_MS } from '@core/helpers/dates.constants';
import { formatIsoDateSaoPaulo, spMidnight } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import { accountFreshness } from '@modules/account/helpers/freshness';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { CHECK_IN_REMINDER_INTERVAL_DAYS } from '../notification.constants';
import { notificationRepository } from '../repositories/notification.repository';
import { dispatchNotification } from './dispatch-notification.use-case';

/**
 * Lembra o check-in quando alguma conta ativa está atrasada ou sem dados e nenhum lembrete
 * saiu nos últimos CHECK_IN_REMINDER_INTERVAL_DAYS dias. Um lembrete por usuário.
 */
export const processCheckInReminders = async (): Promise<void> => {
  const now = new Date();
  const today = spMidnight(now);
  const accounts = await accountRepository.findAllActive();

  const behindByUser = new Map<string, number>();
  for (const account of accounts) {
    // Caixinha não tem extrato: nunca ficaria em dia e o lembrete sairia para sempre.
    if (account.type === 'savings') continue;
    const closingDay = account.type === 'credit_card' ? account.closingDay : null;
    const behind = accountFreshness(account.dataThrough, today, closingDay) !== 'fresh';
    let behindCount = behindByUser.get(account.userId);
    if (behindCount == null) behindCount = 0;
    if (behind) behindCount += 1;
    behindByUser.set(account.userId, behindCount);
  }

  for (const [userId, behind] of behindByUser) {
    if (behind === 0) continue;

    try {
      const last = await notificationRepository.findLatestByType(userId, 'check_in_reminder');
      if (
        last &&
        now.getTime() - last.createdAt.getTime() < CHECK_IN_REMINDER_INTERVAL_DAYS * DAY_MS
      ) {
        continue;
      }

      const subject = behind === 1 ? '1 conta está' : `${behind} contas estão`;
      await dispatchNotification({
        userId,
        type: 'check_in_reminder',
        severity: 'info',
        title: 'Hora do check-in',
        message: `${subject} com dados desatualizados. Envie os arquivos para atualizar seu saldo.`,
        relatedId: null,
        periodId: null,
        dedupeKey: `check-in:${userId}:${formatIsoDateSaoPaulo(today)}`,
        isRead: false,
      });
    } catch (error) {
      logger.error(`[notifications] check-in reminder failed for ${userId}`, error as Error);
    }
  }
};
