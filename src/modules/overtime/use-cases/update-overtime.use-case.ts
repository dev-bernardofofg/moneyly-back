import { toSaoPauloTimezone } from '@core/helpers/dates';
import { NotFoundError } from '@core/errors';
import { calcHours } from '../helpers/calc-hours';
import { overtimeRepository } from '../repositories/overtime.repository';
import { validateActiveCompany } from '../validations/company.validation';
import {
  validateNoOverlap,
  validateOvertimeOwnership,
  validateTimeRange,
} from '../validations/overtime.validation';
import type { UpdateOvertimeInput } from '../overtime.types';

export const updateOvertimeUseCase = async (
  id: string,
  userId: string,
  data: UpdateOvertimeInput
) => {
  const existing = await validateOvertimeOwnership(id, userId);

  const needsRecalc =
    data.companyId !== undefined || data.startTime !== undefined || data.endTime !== undefined;

  let companyId = existing.companyId;
  let hourlyRateSnapshot = Number(existing.hourlyRateSnapshot);
  let startTime = existing.startTime;
  let endTime = existing.endTime;

  // Taxa congelada: só relê a da empresa quando o registro muda de empresa.
  if (data.companyId && data.companyId !== existing.companyId) {
    const newCompany = await validateActiveCompany(data.companyId, userId);
    companyId = newCompany.id;
    hourlyRateSnapshot = Number(newCompany.hourlyRate);
  }
  if (data.startTime) startTime = new Date(data.startTime);
  if (data.endTime) endTime = new Date(data.endTime);

  if (needsRecalc) {
    validateTimeRange(startTime, endTime);
    await validateNoOverlap(userId, companyId, startTime, endTime, id);
  }

  const updatePayload: Parameters<typeof overtimeRepository.update>[2] = {};
  if (data.description !== undefined) updatePayload.description = data.description || null;
  if (companyId !== existing.companyId) updatePayload.companyId = companyId;

  if (needsRecalc) {
    const hoursWorked = calcHours(startTime, endTime);
    const amount = Math.round(hoursWorked * hourlyRateSnapshot);
    const startTimeSP = toSaoPauloTimezone(startTime);
    const month = startTimeSP.getMonth() + 1;
    const year = startTimeSP.getFullYear();

    Object.assign(updatePayload, {
      startTime,
      endTime,
      hoursWorked: hoursWorked.toString(),
      hourlyRateSnapshot,
      amount,
      month,
      year,
    });
  }

  const updated = await overtimeRepository.update(id, userId, updatePayload);
  if (!updated) throw new NotFoundError('Registro de hora extra não encontrado');

  return updated;
};
