import { spMidnight } from '@core/helpers/dates';
import type { NewCdiRate } from '@infra/db/schema.types';
import type { SgsPoint } from '../market-rate.types';

export const toCdiRate = ({ data, valor }: SgsPoint): NewCdiRate => {
  const [day, month, year] = data.split('/');
  return { date: spMidnight(`${year}-${month}-${day}`), rate: valor };
};
