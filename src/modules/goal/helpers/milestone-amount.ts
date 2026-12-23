import { PERCENT_BASE } from '@core/helpers/percent.constants';

export function calculateMilestoneAmount(targetAmount: number, percentage: number): number {
  return Math.floor((Number(targetAmount) * percentage) / PERCENT_BASE);
}
