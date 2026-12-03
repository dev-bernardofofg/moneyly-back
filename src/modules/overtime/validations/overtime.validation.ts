import { NotFoundError, BadRequestError } from '@core/errors';
import { overtimeRepository } from '../repositories/overtime.repository';
import type { OvertimeWithCompany } from '../repositories/IOvertimeRepository';

export async function validateOvertimeOwnership(
  id: string,
  userId: string
): Promise<OvertimeWithCompany> {
  const record = await overtimeRepository.findByIdAndUserId(id, userId);
  if (!record) throw new NotFoundError('Registro de hora extra não encontrado');
  return record;
}

export function validateTimeRange(startTime: Date, endTime: Date): void {
  if (endTime <= startTime) {
    throw new BadRequestError('endTime deve ser posterior a startTime');
  }
  if (startTime > new Date()) {
    throw new BadRequestError('startTime não pode ser no futuro');
  }
}
