import { NotFoundError } from '@core/errors';
import { overtimeRepository } from '@modules/overtime/repositories/overtime.repository';
import { transactionRepository } from '../repositories/transaction.repository';

export const deleteTransactionUseCase = async (id: string, userId: string) => {
  const deleted = await transactionRepository.delete(id, userId);
  if (!deleted) throw new NotFoundError('Transação não encontrada');

  if (deleted.overtimeRecordId) {
    await overtimeRepository.clearTransactionId(deleted.overtimeRecordId, userId);
  }

  return deleted;
};
