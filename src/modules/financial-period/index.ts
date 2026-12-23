/**
 * Interface pública do módulo financial-period (interno, sem router).
 * Períodos financeiros: linha do tempo [startDate, endDate) gravada, um aberto por usuário.
 */
export { financialPeriodService } from './financial-period.service';
export { ensurePeriodExists } from './middlewares/ensure-period-exists';
export * from './helpers/financial-period';
export type * from './financial-period.types';
export {
  DEFAULT_FINANCIAL_DAY_END,
  DEFAULT_FINANCIAL_DAY_START,
} from './financial-period.constants';
export { financialPeriodRepository } from './repositories/financial-period.repository';
export { containing, lastDayOf, missingPeriods } from './helpers/timeline';
export { reconcileRowPeriods } from './use-cases/reconcile-row-periods.use-case';
export { startPeriod } from './use-cases/start-period.use-case';
