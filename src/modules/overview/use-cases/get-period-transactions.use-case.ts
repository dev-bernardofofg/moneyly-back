import { getCurrentSaoPauloDate } from '@core/helpers/dates';
import type { FinancialPeriod } from '@infra/db/schema.types';
import { formatPeriodLabel, getCurrentFinancialPeriod } from '@modules/financial-period';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import type { TransactionWithCategory } from '@modules/transaction';
import { transactionRepository } from '@modules/transaction';
import type { AvailablePeriod, FinancialDays } from '../overview.types';

const toAvailablePeriod = (
  period: Pick<FinancialPeriod, 'id' | 'startDate' | 'endDate'>,
  transactionCount: number
): AvailablePeriod => ({
  id: period.id,
  startDate: period.startDate,
  endDate: period.endDate,
  label: formatPeriodLabel(period.startDate, period.endDate),
  transactionCount,
});

// Inativo e sem lançamento não vem na listagem, mas pode ter fatura que fecha nele.
const findUnlistedPeriod = async (
  userId: string,
  financial?: FinancialDays,
  periodId?: string
): Promise<FinancialPeriod | undefined> => {
  if (periodId) return financialPeriodRepository.findById(periodId, userId);
  if (!financial) return undefined;
  const { startDate, endDate } = getCurrentFinancialPeriod(financial.startDay, financial.endDay);
  const stored = await financialPeriodRepository.findByUserAndDateRange(userId, startDate, endDate);
  return stored.find(
    (period) =>
      period.startDate.getTime() === startDate.getTime() &&
      period.endDate.getTime() === endDate.getTime()
  );
};

export const getPeriodTransactionsUseCase = async (
  userId: string,
  financial?: FinancialDays,
  periodId?: string
) => {
  const storedPeriods = await financialPeriodRepository.findAllByUserWithTransactionCount(userId);

  const availablePeriods = storedPeriods.map((p) => toAvailablePeriod(p, p.transactionCount));

  let selectedPeriod: AvailablePeriod | undefined;

  if (periodId) {
    selectedPeriod = availablePeriods.find((p) => p.id === periodId);
  } else if (financial) {
    const currentPeriod = getCurrentFinancialPeriod(financial.startDay, financial.endDay);
    selectedPeriod = availablePeriods.find(
      (p) =>
        p.startDate.getTime() === currentPeriod.startDate.getTime() &&
        p.endDate.getTime() === currentPeriod.endDate.getTime()
    );
  }

  if (!selectedPeriod) {
    const unlisted = await findUnlistedPeriod(userId, financial, periodId);
    if (unlisted) {
      selectedPeriod = toAvailablePeriod(unlisted, 0);
      availablePeriods.push(selectedPeriod);
      availablePeriods.sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
    }
  }

  let transactions: TransactionWithCategory[];
  if (selectedPeriod) {
    transactions = await transactionRepository.findByPeriodId(userId, selectedPeriod.id);
  } else if (periodId) {
    transactions = [];
  } else {
    const today = getCurrentSaoPauloDate();
    const currentPeriod = financial
      ? getCurrentFinancialPeriod(financial.startDay, financial.endDay)
      : { startDate: new Date(today.getFullYear(), today.getMonth(), 1), endDate: today };
    transactions = await transactionRepository.findByUserId(userId, {
      startDate: currentPeriod.startDate,
      endDate: currentPeriod.endDate,
    });
  }

  return { transactions, availablePeriods, selectedPeriod };
};
