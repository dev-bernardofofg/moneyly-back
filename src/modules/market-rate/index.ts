/**
 * Interface pública do módulo market-rate (taxas de mercado do Banco Central). Interno, sem router.
 */
export { cdiRateRepository } from './repositories/cdi-rate.repository';
export { syncCdiRates } from './use-cases/sync-cdi-rates.use-case';
export type { CdiRate } from './market-rate.types';
