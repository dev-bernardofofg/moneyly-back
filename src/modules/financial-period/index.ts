/**
 * Interface pública do módulo financial-period (interno, sem router).
 * Períodos financeiros: linha do tempo [startDate, endDate) gravada, um aberto por usuário.
 */
export { financialPeriodService } from './financial-period.service';
export { ensurePeriodExists } from './middlewares/ensure-period-exists';
export * from './helpers/financial-period';
export type * from './financial-period.types';
