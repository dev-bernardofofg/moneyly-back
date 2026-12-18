import { NotFoundError } from '@core/errors';
import { userRepository } from '../repositories/user.repository';

export const updateFinancialPeriodUseCase = async (
  userId: string,
  financialDayStart: number,
  financialDayEnd: number
) => {
  const user = await userRepository.updateFinancialPeriod(
    userId,
    financialDayStart,
    financialDayEnd
  );
  if (!user) throw new NotFoundError('Usuário não encontrado');
  return user;
};
