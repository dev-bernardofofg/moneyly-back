import { categoryRepository } from '../repositories/category.repository';
import {
  validateCategoryExistsByUserId,
  validateCategoryIsNotInUse,
  validateHideGlobalCategory,
} from '../validations/category.validation';

export const deleteCategoryUseCase = async (id: string, userId: string) => {
  const category = await validateCategoryExistsByUserId(id, userId);
  if (category.isGlobal) {
    await validateHideGlobalCategory(id, userId);
    return [];
  }
  await validateCategoryIsNotInUse(id);
  return categoryRepository.delete(id, userId);
};
