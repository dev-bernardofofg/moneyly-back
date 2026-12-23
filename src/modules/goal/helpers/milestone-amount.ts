import { PERCENT_BASE } from '../goal.constants';

export function calculateMilestoneAmount(targetAmount: number, percentage: number): number {
  return Math.floor((Number(targetAmount) * percentage) / PERCENT_BASE);
}
