import { categoryRepository } from '../repositories/category.repository';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors';

export const validateCategoryNameAvailable = async (
  name: string,
  userId: string,
  ignoreCategoryId?: string
) => {
  const matches = await categoryRepository.findByNameVisibleToUser(name, userId);
  if (matches.some((category) => category.id !== ignoreCategoryId)) {
    throw new BadRequestError('Categoria já existe');
  }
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
