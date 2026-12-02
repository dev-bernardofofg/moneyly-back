import { calculateGoalStatus, getNextMilestone } from '../helpers/goal-status';
import { goalRepository } from '../repositories/goal.repository';
import { listGoalsUseCase } from './list-goals.use-case';

export const getGoalStatusUseCase = async (userId: string) => {
  const goals = await listGoalsUseCase(userId);
  const goalsWithProgress = await Promise.all(
    goals.map((goal) => goalRepository.getGoalWithMilestones(goal.id))
  );
  return goalsWithProgress
    .filter((goal) => goal !== null)
    .map((goal) => ({
      ...goal,
      status: calculateGoalStatus(goal.progress.percentage, goal.progress.daysRemaining),
      nextMilestone: getNextMilestone(goal.milestones),
    }));
};
