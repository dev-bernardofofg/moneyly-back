import { NotFoundError } from '@core/errors';
import { categoryRepository } from '../repositories/category.repository';
import { userCategoryPreferencesRepository } from '../repositories/user-category-preferences.repository';

export const showCategoryUseCase = async (id: string, userId: string) => {
  const category = await categoryRepository.findGlobalById(id);
  if (!category) {
    throw new NotFoundError('Categoria não encontrada');
  }
  await userCategoryPreferencesRepository.delete(userId, id);
  return category;
};
