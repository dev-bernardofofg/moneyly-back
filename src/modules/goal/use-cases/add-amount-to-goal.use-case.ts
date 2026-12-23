import { logger } from '@core/lib/logger';
import { BadRequestError } from '@core/errors';
import { notifyGoalMilestones } from '@modules/notification';
import { goalRepository } from '../repositories/goal.repository';
import { validateGoal, validateUpdateGoal } from '../validations/goal.validation';

export const addAmountToGoalUseCase = async (userId: string, goalId: string, amount: number) => {
  const goal = await goalRepository.findByIdAndUserId(goalId, userId);
  validateGoal(goal, userId);

  const milestonesBefore = await goalRepository.findMilestonesByGoalId(goalId);

  const updatedGoal = await goalRepository.addAmount(goalId, amount);
  if (!updatedGoal) throw new BadRequestError('O valor acumulado passa do limite da meta.');
  validateUpdateGoal(updatedGoal);

  const result = await goalRepository.getGoalWithMilestones(goalId);

  if (result) {
    const reachedBefore = new Set(milestonesBefore.filter((m) => m.isReached).map((m) => m.id));
    const newlyReached = result.milestones.filter((m) => m.isReached && !reachedBefore.has(m.id));

    if (newlyReached.length > 0) {
      try {
        await notifyGoalMilestones(userId, updatedGoal, newlyReached);
      } catch (error) {
        // Falha de notificação nunca quebra o add-amount.
        logger.error('[goals] milestone notification failed', error as Error);
      }
    }
  }

  return result;
};
