import { parseTransactionDate } from '@core/helpers/dates';
import { logger } from '@core/lib/logger';
import { userRepository } from '@modules/user';
import { freeBalanceSnapshotRepository } from '../repositories/free-balance-snapshot.repository';
import { getFreeBalanceUseCase } from './get-free-balance.use-case';

export const saveFreeBalanceSnapshots = async (): Promise<number> => {
  const day = parseTransactionDate();
  const users = await userRepository.findAll();

  let saved = 0;
  let failures = 0;
  for (const user of users) {
    // Calcular o Saldo Livre antes do onboarding criaria período com os dias ainda não escolhidos.
    if (user.firstAccess) continue;

    try {
      const { total, confidence } = await getFreeBalanceUseCase(user.id);
      await freeBalanceSnapshotRepository.upsert({ userId: user.id, day, total, confidence });
      saved += 1;
    } catch (error) {
      failures += 1;
      logger.error(`[overview] free balance snapshot failed for user ${user.id}`, error as Error);
    }
  }
  if (failures > 0) throw new Error(`Falha ao gravar o Saldo Livre de ${failures} usuário(s)`);
  return saved;
};
