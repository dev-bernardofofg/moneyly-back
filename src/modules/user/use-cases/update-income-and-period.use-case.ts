import { NotFoundError } from '@core/errors';
import { userRepository } from '../repositories/user.repository';

export const updateIncomeAndPeriodUseCase = async (
  userId: string,
  financialDayStart: number,
  financialDayEnd: number
) => {
  const user = await userRepository.updateIncomeAndPeriod(
    userId,
    financialDayStart,
    financialDayEnd
  );
  if (!user) throw new NotFoundError('Usuário não encontrado');
  return user;
};
