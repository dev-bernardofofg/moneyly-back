import { categoryRepository } from '../repositories/category.repository';
import { validateCategoryNameAvailable } from '../validations/category.validation';

export const createCategoryUseCase = async (name: string, userId: string) => {
  await validateCategoryNameAvailable(name, userId);
  const category = await categoryRepository.create({ name, userId });
  return category;
};
