import { categoryRepository } from '@modules/category/repositories/category.repository';
import { NotFoundError } from '@core/errors';

export const validateCategoryExistsForUser = async (categoryId: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(categoryId, userId);
  if (!category) {
    throw new NotFoundError('Categoria não encontrada ou não pertence ao usuário');
  }
  return category;
};
