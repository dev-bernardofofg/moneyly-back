import { HOURS_DECIMALS_FACTOR, MS_PER_HOUR } from '../overtime.constants';

export function calcHours(startTime: Date, endTime: Date): number {
  const hours = (endTime.getTime() - startTime.getTime()) / MS_PER_HOUR;
  return Math.round(hours * HOURS_DECIMALS_FACTOR) / HOURS_DECIMALS_FACTOR;
}
