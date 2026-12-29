import { categoryRepository } from '../repositories/category.repository';

export const listHiddenCategoriesUseCase = async (userId: string) => {
  return categoryRepository.findHiddenByUserId(userId);
};
