/**
 * Interface pública do módulo overview (dashboard, insights, Saldo Livre, comparativo F4, previews F5).
 * O router fica fora: só o routes.ts o importa, pelo arquivo.
 */
export { expectedIncomeForPeriod } from './helpers/expected-income';
export { saveFreeBalanceSnapshots } from './use-cases/save-free-balance-snapshots.use-case';
