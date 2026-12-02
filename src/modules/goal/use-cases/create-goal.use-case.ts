import { financialPeriodService } from '@modules/financial-period';
import type { CreateGoalInput } from '../goal.types';
import { monthsUntilDate } from '../helpers/months-until-date';
import { goalRepository } from '../repositories/goal.repository';

export const createGoalUseCase = async (userId: string, data: CreateGoalInput) => {
  const targetDate = new Date(data.targetDate);

  const [goal] = await Promise.all([
    goalRepository.create({
      userId,
      title: data.title,
      description: data.description,
      targetAmount: data.targetAmount,
      targetDate,
    }),
    financialPeriodService.createNextPeriods(userId, monthsUntilDate(targetDate)),
  ]);

  return goal;
};
