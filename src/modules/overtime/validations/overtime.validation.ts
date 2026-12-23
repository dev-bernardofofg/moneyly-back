import { NotFoundError, BadRequestError, ConflictError } from '@core/errors';
import { calcHours } from '../helpers/calc-hours';
import { OVERTIME_MAX_HOURS } from '../overtime.constants';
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
  if (calcHours(startTime, endTime) > OVERTIME_MAX_HOURS) {
    throw new BadRequestError(`A duração não pode passar de ${OVERTIME_MAX_HOURS} horas`);
  }
}

export async function validateNoOverlap(
  userId: string,
  companyId: string,
  startTime: Date,
  endTime: Date,
  ignoreId?: string
): Promise<void> {
  const overlapping = await overtimeRepository.findOverlapping(
    userId,
    companyId,
    startTime,
    endTime,
    ignoreId
  );
  if (overlapping) {
    throw new ConflictError('Já existe um registro de hora extra nesse intervalo para a empresa');
  }
}
