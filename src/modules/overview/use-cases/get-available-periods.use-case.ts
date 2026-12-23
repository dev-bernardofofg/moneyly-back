import { financialPeriodRepository, periodLabelOf } from '@modules/financial-period';

export const getAvailablePeriodsUseCase = async (userId: string) => {
  const storedPeriods = await financialPeriodRepository.findAllByUserWithTransactionCount(userId);

  return storedPeriods.map((p) => ({
    id: p.id,
    startDate: p.startDate,
    endDate: p.endDate,
    label: periodLabelOf(p),
    transactionCount: p.transactionCount,
  }));
};
