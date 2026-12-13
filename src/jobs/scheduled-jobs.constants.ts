import {
  processBillReminders,
  processCardBillReminders,
  processCheckInReminders,
} from '@modules/notification';
import { syncCdiRates } from '@modules/market-rate';
import { processRecurringTransactions } from '@modules/recurring-transaction';

// Sequencial: recorrências avançam o calendário antes dos lembretes que leem nextExecution.
export const SCHEDULED_JOBS = [
  { name: 'recurring transactions', run: processRecurringTransactions },
  { name: 'bill reminders', run: processBillReminders },
  { name: 'card bill reminders', run: processCardBillReminders },
  { name: 'check-in reminders', run: processCheckInReminders },
  { name: 'cdi rates', run: syncCdiRates },
] as const;
