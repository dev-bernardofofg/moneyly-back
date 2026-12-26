import {
  processBillReminders,
  processCardBillReminders,
  processCheckInReminders,
} from '@modules/notification';
import { reconcileRowPeriods } from '@modules/financial-period';
import { syncCdiRates } from '@modules/market-rate';
import { saveFreeBalanceSnapshots } from '@modules/overview';
import { processRecurringTransactions } from '@modules/recurring-transaction';
import { cleanupStaleData } from './cleanup-stale-data';

// Sequencial: recorrências avançam o calendário antes dos lembretes que leem nextExecution.
export const SCHEDULED_JOBS = [
  { name: 'recurring transactions', run: processRecurringTransactions },
  { name: 'row period reconciliation', run: reconcileRowPeriods },
  { name: 'bill reminders', run: processBillReminders },
  { name: 'card bill reminders', run: processCardBillReminders },
  { name: 'check-in reminders', run: processCheckInReminders },
  { name: 'cdi rates', run: syncCdiRates },
  { name: 'cleanup stale data', run: cleanupStaleData },
  // Por último: se o cron estourar o tempo aqui, os lembretes já saíram.
  { name: 'free balance snapshots', run: saveFreeBalanceSnapshots },
] as const;
