import { categoryRepository } from '../repositories/category.repository';
import { userCategoryPreferencesRepository } from '../repositories/user-category-preferences.repository';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors';

export const validateCategoryNameAvailable = async (
  name: string,
  userId: string,
  ignoreCategoryId?: string
) => {
  const matches = await categoryRepository.findByNameVisibleToUser(name, userId);
  const taken = matches.filter((category) => category.id !== ignoreCategoryId);
  const [first] = taken;
  if (!first) return;
  // A busca traz as ocultas e sem ordem: com uma visível no meio, mostrar a oculta não resolve.
  if (taken.length === 1 && first.isGlobal) {
    const preference = await userCategoryPreferencesRepository.findByUserIdAndCategoryId(
      userId,
      first.id
    );
    if (preference?.isVisible === false) {
      throw new BadRequestError(`Já existe ${first.name} nas ocultas.`);
    }
  }
  throw new BadRequestError('Categoria já existe');
};

export const validateCategoryExistsByUserId = async (id: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(id, userId);
  if (!category) {
    throw new NotFoundError('Categoria não encontrada');
  }
  return category;
};

export const validateCategoryIsNotInUse = async (id: string) => {
  const usage = await categoryRepository.countUsage(id);
  const blockers: string[] = [];
  if (usage.transactions > 0) blockers.push(`${usage.transactions} lançamento(s)`);
  if (usage.recurringTransactions > 0) {
    blockers.push(`${usage.recurringTransactions} recorrência(s)`);
  }
  if (usage.budgets > 0) blockers.push(`${usage.budgets} orçamento(s)`);
  if (blockers.length === 0) return;
  throw new ConflictError(
    `Não é possível excluir: a categoria tem ${blockers.join(', ')}. Mova ou remova antes de excluir.`
  );
};

export const validateCategoryIsNotGlobal = async (id: string, userId: string) => {
  const category = await categoryRepository.findByIdAndUserId(id, userId);
  if (category?.isGlobal) {
    throw new BadRequestError('Não é possível editar categorias globais');
  }
};

export const validateHideGlobalCategory = async (id: string, userId: string) => {
  const category = await categoryRepository.hideGlobalCategoryForUser(userId, id);
  if (!category) {
    throw new BadRequestError('Não é possível ocultar categorias globais');
  }
};
