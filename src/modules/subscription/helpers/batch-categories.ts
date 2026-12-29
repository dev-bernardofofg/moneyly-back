import { categoryRepository } from '@modules/category';
import { validateCategoryExistsForUser } from '@modules/transaction';

// Global vale mesmo oculta: a sugestão traz a categoria que os lançamentos da pessoa já usam.
export const validateBatchCategories = async (
  userId: string,
  categoryIds: string[]
): Promise<void> => {
  const globals = await categoryRepository.findGlobalCategories();
  const globalIds = new Set(globals.map(({ id }) => id));
  const others = [...new Set(categoryIds)].filter((id) => !globalIds.has(id));
  await Promise.all(others.map((id) => validateCategoryExistsForUser(id, userId)));
};
