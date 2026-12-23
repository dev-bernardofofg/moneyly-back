import {
  processBillReminders,
  processCardBillReminders,
  processCheckInReminders,
} from '@modules/notification';
import { syncCdiRates } from '@modules/market-rate';
import { processRecurringTransactions } from '@modules/recurring-transaction';
import { cleanupStaleData } from './cleanup-stale-data';
// Direto do arquivo: o index de auth carrega o router e o middleware de autenticação.
import { purgeExpiredRefreshTokensUseCase } from '@modules/auth/use-cases/purge-expired-refresh-tokens.use-case';

// Sequencial: recorrências avançam o calendário antes dos lembretes que leem nextExecution.
export const SCHEDULED_JOBS = [
  { name: 'recurring transactions', run: processRecurringTransactions },
  { name: 'bill reminders', run: processBillReminders },
  { name: 'card bill reminders', run: processCardBillReminders },
  { name: 'check-in reminders', run: processCheckInReminders },
  { name: 'cdi rates', run: syncCdiRates },
  { name: 'cleanup stale data', run: cleanupStaleData },
  { name: 'expired refresh tokens', run: purgeExpiredRefreshTokensUseCase },
] as const;
