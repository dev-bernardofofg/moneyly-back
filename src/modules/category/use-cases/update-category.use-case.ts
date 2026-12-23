import { categoryRepository } from '../repositories/category.repository';
import {
  validateCategoryExistsByUserId,
  validateCategoryIsNotGlobal,
  validateCategoryNameAvailable,
} from '../validations/category.validation';

export const updateCategoryUseCase = async (id: string, name: string, userId: string) => {
  await validateCategoryExistsByUserId(id, userId);
  await validateCategoryIsNotGlobal(id, userId);
  await validateCategoryNameAvailable(name, userId, id);
  const category = await categoryRepository.update(id, userId, { name, userId });
  return category;
};
