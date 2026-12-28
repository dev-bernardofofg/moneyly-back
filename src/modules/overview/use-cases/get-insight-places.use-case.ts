import { NotFoundError } from '@core/errors';
import { financialPeriodService } from '@modules/financial-period';
import { transactionRepository, validateCategoryExistsForUser } from '@modules/transaction';
import { groupPlaces } from '../helpers/places';
import type { IPlace } from '../overview.types';

export const getInsightPlacesUseCase = async (
  userId: string,
  periodId: string,
  categoryId: string
): Promise<IPlace[]> => {
  const period = await financialPeriodService.getPeriodById(periodId, userId);
  if (!period) throw new NotFoundError('Período não encontrado');
  await validateCategoryExistsForUser(categoryId, userId);

  const rows = await transactionRepository.findCategoryRows(userId, period.id, categoryId);
  return groupPlaces(rows);
};
