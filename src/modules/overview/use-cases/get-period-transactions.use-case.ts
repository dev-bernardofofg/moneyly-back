import type { FinancialPeriod } from '@infra/db/schema.types';
import { financialPeriodService, periodLabelOf } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import type { TransactionWithCategory } from '@modules/transaction';
import { transactionRepository } from '@modules/transaction';
import type { AvailablePeriod } from '../overview.types';

const toAvailablePeriod = (
  period: Pick<FinancialPeriod, 'id' | 'startDate' | 'endDate'>,
  transactionCount: number
): AvailablePeriod => ({
  id: period.id,
  startDate: period.startDate,
  endDate: period.endDate,
  label: periodLabelOf(period),
  transactionCount,
});

/** Sem periodId, o período atual é o aberto. */
export const getPeriodTransactionsUseCase = async (userId: string, periodId?: string) => {
  // Antes da listagem: no primeiro acesso é aqui que o aberto passa a existir.
  let current: FinancialPeriod | undefined;
  let selectedId = periodId;
  if (!selectedId) {
    current = await financialPeriodService.ensureCurrentPeriodExists(userId);
    selectedId = current.id;
  }

  const storedPeriods = await financialPeriodRepository.findAllByUserWithTransactionCount(userId);
  const availablePeriods = storedPeriods.map((p) => toAvailablePeriod(p, p.transactionCount));
  let selectedPeriod = availablePeriods.find((p) => p.id === selectedId);

  // Inativo e sem lançamento não vem na listagem, mas pode ter fatura que fecha nele.
  if (!selectedPeriod) {
    let unlisted = current;
    if (periodId) unlisted = await financialPeriodRepository.findById(periodId, userId);
    if (unlisted) {
      selectedPeriod = toAvailablePeriod(unlisted, 0);
      availablePeriods.push(selectedPeriod);
      availablePeriods.sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
    }
  }

  let transactions: TransactionWithCategory[] = [];
  if (selectedPeriod) {
    transactions = await transactionRepository.findByPeriodId(userId, selectedPeriod.id);
  }

  return { transactions, availablePeriods, selectedPeriod };
};
