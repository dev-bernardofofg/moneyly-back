/**
 * Interface pública do módulo recurring-transaction.
 */
export { createRecurringTransactionUseCase } from './use-cases/create-recurring-transaction.use-case';
export { processRecurringTransactions } from './use-cases/process-recurring-transactions.use-case';
export { recurringTransactionRepository } from './repositories/recurring-transaction.repository';
export { calculateFirstExecution, calculateNextExecution } from './helpers/execution-dates';
export type {
  PaymentRow,
  RecurrenceSchedule,
  RecurringFrequency,
} from './recurring-transaction.types';
export { buildNewRecurrence } from './helpers/new-recurrence';
export { calcMonthsNeeded } from './helpers/installments';
export { isPayableRecurrence, matchRecurringPayments } from './helpers/payment-match';
export { findSalary, occurrencesBetween, overtimeMonthForSalary } from './helpers/occurrences';
export {
  getOccurrenceKey,
  materializedOccurrenceKeys,
  unpaidOccurrences,
} from './helpers/occurrence-key';
export {
  isMonthlyIncome,
  pickSalaryRecurrence,
  salaryOccurrenceNear,
} from './helpers/salary-occurrence';
export {
  fromSubscriptionSchema,
  fromSuggestionsSchema,
} from './schemas/recurring-transaction.schema';
export {
  PAYMENT_LOOKBACK_DAYS,
  SALARY_MATCH_DAYS,
  SALARY_MIN_SHARE,
} from './recurring-transaction.constants';
