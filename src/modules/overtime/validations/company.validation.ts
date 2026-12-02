import { NotFoundError } from '@core/errors';
import { companyRepository } from '../repositories/company.repository';
import type { Company } from '@infra/db/schema.types';

export async function validateCompanyOwnership(id: string, userId: string): Promise<Company> {
  const company = await companyRepository.findByIdAndUserId(id, userId);
  if (!company) throw new NotFoundError('Empresa não encontrada');
  return company;
}

export async function validateActiveCompany(id: string, userId: string): Promise<Company> {
  const company = await validateCompanyOwnership(id, userId);
  if (!company.isActive) throw new NotFoundError('Empresa não encontrada');
  return company;
}
