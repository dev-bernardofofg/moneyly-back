import { NotFoundError } from '@core/errors';
import { financialPeriodRepository } from '../repositories/financial-period.repository';

export async function getPeriodDays(userId: string) {
  const days = await financialPeriodRepository.findUserPeriodDays(userId);
  if (!days) throw new NotFoundError('Usuário não encontrado');
  return days;
}
