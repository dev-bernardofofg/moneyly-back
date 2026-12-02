import { NotFoundError } from '@core/errors';
import { companyRepository } from '../repositories/company.repository';
import { validateActiveCompany } from '../validations/company.validation';
import type { UpdateCompanyInput } from '../overtime.types';

export const updateCompanyUseCase = async (
  id: string,
  userId: string,
  data: UpdateCompanyInput
) => {
  await validateActiveCompany(id, userId);

  const payload: Parameters<typeof companyRepository.update>[2] = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.hourlyRate !== undefined) payload.hourlyRate = data.hourlyRate;

  const updated = await companyRepository.update(id, userId, payload);
  if (!updated) throw new NotFoundError('Empresa não encontrada');
  return updated;
};
