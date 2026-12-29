import { NotFoundError } from '@core/errors';
import { categoryRepository } from '../repositories/category.repository';

export const showCategoryUseCase = async (id: string, userId: string) => {
  const category = await categoryRepository.findGlobalById(id);
  if (!category) {
    throw new NotFoundError('Categoria não encontrada');
  }
  await categoryRepository.showGlobalCategoryForUser(userId, id);
  return category;
};
