/**
 * Interface pública do módulo account-management (F12 — casos de uso de contas e cartões). O router
 * fica fora: só o routes.ts o importa, pelo arquivo.
 * Fica acima de account: saldo, reatribuição de fatura e remoção leem transaction, transfer e
 * recurring-transaction, que por sua vez dependem de account.
 */
export { listAccountsUseCase } from './use-cases/account.use-cases';
