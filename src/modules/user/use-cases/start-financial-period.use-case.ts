import { BadRequestError, ConflictError } from '@core/errors';
import { parseTransactionDate } from '@core/helpers/dates';
import type {
  PeriodState,
  StartPeriodInput,
} from '@modules/financial-period/financial-period.types';
import { financialPeriodRepository } from '@modules/financial-period/repositories/financial-period.repository';
import { startPeriod } from '@modules/financial-period/use-cases/start-period.use-case';
import { userRepository } from '../repositories/user.repository';

/** Primeiro acesso: início do período atual e data prevista (exclusiva). Só uma vez por usuário. */
export const startFinancialPeriodUseCase = async (
  userId: string,
  input: StartPeriodInput
): Promise<PeriodState> => {
  const today = parseTransactionDate();
  if (input.startDate > today) {
    throw new BadRequestError('O início do período não pode ser depois de hoje');
  }
  if (input.expectedEnd <= input.startDate) {
    throw new BadRequestError('A data prevista deve ser depois do início do período');
  }

  return financialPeriodRepository.withTimelineLock(userId, async (tx) => {
    const finished = await userRepository.finishFirstAccess(tx, userId);
    if (!finished) throw new ConflictError('O primeiro acesso já foi concluído');
    return startPeriod(tx, userId, input, today);
  });
};
