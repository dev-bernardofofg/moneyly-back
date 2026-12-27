/**
 * Interface pública do módulo account (F12 — contas e cartões). Interno, sem router: as rotas
 * ficam em account-management. Não importa módulo de negócio.
 */
export { accountRepository } from './repositories/account.repository';
export {
  findCardIds,
  resolveAccount,
  resolveAccountId,
  withResolvedAccount,
} from './use-cases/account.use-cases';
export { resolveBillAmount } from './helpers/bill-amount';
export {
  billCycleIn,
  billDueDateFor,
  billingDateFor,
  closedDueDates,
  closingDateOf,
  duesClosingIn,
  invoiceDueDate,
  nearestClosedDueDate,
  nearestDueDate,
  nextDueDate,
  rebilledDueDate,
  statementDueOf,
} from './helpers/billing-date';
export { cardOpenBillRepository } from './repositories/card-open-bill.repository';
export { cardBillPaymentRepository } from './repositories/card-bill-payment.repository';
export { accountFreshness } from './helpers/freshness';
export type {
  AccountFreshness,
  AppliedInformedBills,
  BillAmount,
  IBillPaymentOutflow,
  IImportedOutflow,
  InformedBill,
  InformedBillsSummary,
  PredictedBillAmount,
} from './account.types';
export {
  applyInformedBills,
  isChargeInformed,
  oldestInformedAt,
  summarizeInformedBills,
  toInformedBills,
} from './helpers/informed-bills';
export { cardIdsOf } from './helpers/card-ids';
export {
  validateActiveAccount,
  validateActiveCard,
  validateUniqueAccountName,
} from './validations/account.validation';
export { billPaymentOutflowRepository } from './repositories/bill-payment-outflow.repository';
export { cardLockRepository } from './repositories/card-lock.repository';
export type { CardOpenBillValue } from './repositories/ICardOpenBillRepository';
export { DUPLICATE_ACCOUNT_NAME_MESSAGE } from './account.constants';
export type { AccountCreate, AccountUpdate } from './repositories/IAccountRepository';
