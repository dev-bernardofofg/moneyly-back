import { PaginationHelper } from '@core/helpers/pagination';
import { overtimeRepository } from '../repositories/overtime.repository';
import type { OvertimeListFilters } from '../overtime.types';

export const listOvertimeUseCase = async (userId: string, filters: OvertimeListFilters) => {
  const { page, limit, ...rest } = filters;
  const pagination = PaginationHelper.validateAndParse({ page, limit });
  return overtimeRepository.findByUserIdPaginated(userId, rest, pagination);
};
