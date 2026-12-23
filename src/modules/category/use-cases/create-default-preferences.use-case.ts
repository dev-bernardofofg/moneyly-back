import { logger } from '@core/lib/logger';
import { createGlobalCategories } from '@infra/db/seed';
import { categoryRepository } from '../repositories/category.repository';
import { userCategoryPreferencesRepository } from '../repositories/user-category-preferences.repository';

export async function createDefaultPreferencesForUser(userId: string) {
  try {
    let globalCategoriesData = await categoryRepository.findGlobalCategories();

    if (globalCategoriesData.length === 0) {
      logger.warn('Nenhuma categoria global encontrada, criando agora');
      try {
        await createGlobalCategories();
        globalCategoriesData = await categoryRepository.findGlobalCategories();
      } catch (error) {
        logger.error('Falha ao criar categorias globais automaticamente', error as Error);
        if (globalCategoriesData.length === 0) {
          logger.warn('Usuário criado sem categorias padrão', { userId });
          return [];
        }
      }
    }

    const categoryIds = globalCategoriesData.map((cat) => cat.id);
    const preferences = await userCategoryPreferencesRepository.createDefaultPreferencesForUser(
      userId,
      categoryIds
    );

    logger.info('Preferências padrão criadas', { userId, count: preferences.length });
    return preferences;
  } catch (error) {
    logger.error('Erro ao criar preferências padrão', error as Error, { userId });
    throw error;
  }
}
