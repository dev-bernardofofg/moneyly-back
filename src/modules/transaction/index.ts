/**
 * Interface pública do módulo transaction.
 */
export { createTransactionUseCase } from './use-cases/create-transaction.use-case';
export { transactionRepository } from './repositories/transaction.repository';
export type { TransactionWithCategory } from './repositories/transaction.repository';
export type {
  CardUnpostedRow,
  CategorizedFlowItem,
  CategoryChartData,
  IAccountCategoryFlow,
  IAccountCut,
  InstallmentLine,
  InstallmentSeriesKey,
  KeyedRecurrence,
  ProjectedInstallment,
  TransactionStats,
  UnpostedPeriod,
} from './transaction.types';
export type {
  AccountCategoryTotal,
  CardDueTotal,
  IBillCategoryTotal,
  IAccountFlowRow,
  IFlowRow,
  LastLinkedRow,
  IPeriodAccount,
  IPlaceRow,
  PeriodCategoryTotal,
} from './repositories/ITransactionRepository';
export {
  INSTALLMENT_MARK,
  SAVINGS_DEPOSIT_TITLE,
  SAVINGS_WITHDRAW_TITLE,
} from './transaction.constants';
export {
  validateCategoryExistsForUser,
  validateCategoryReadableForUser,
} from './validations/transaction.validation';
export { flowTotals } from './helpers/flow-totals';
export { placeName } from './helpers/place-name';
export { recurrenceKey, titleKey } from './helpers/title-key';
export { savingsDirectionOf } from './helpers/savings-move';
export { isYieldExternalId } from './helpers/statement-source';
export { cardUnposted, cardUnpostedByPeriod } from './use-cases/card-unposted.use-case';
export {
  groupSeries,
  projectCardInstallments,
  toBillLines,
  toInstallmentLines,
} from './helpers/project-installments';
export { billTotal } from './use-cases/bill-total.use-case';
export { projectedInstallments } from './use-cases/projected-installments.use-case';
