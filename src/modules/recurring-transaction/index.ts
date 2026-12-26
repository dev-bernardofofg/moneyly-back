/**
 * Interface pública do módulo recurring-transaction.
 */
export { createRecurringTransactionUseCase } from './use-cases/create-recurring-transaction.use-case';
export { processRecurringTransactions } from './use-cases/process-recurring-transactions.use-case';
export { recurringTransactionRepository } from './repositories/recurring-transaction.repository';
export { calculateFirstExecution, calculateNextExecution } from './helpers/execution-dates';
export type { RecurrenceSchedule, RecurringFrequency } from './recurring-transaction.types';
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
export { fromSubscriptionSchema } from './schemas/recurring-transaction.schema';
export { SALARY_MATCH_DAYS, SALARY_MIN_SHARE } from './recurring-transaction.constants';
