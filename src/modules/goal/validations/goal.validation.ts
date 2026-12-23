import type { Goal } from '@infra/db/schema.types';
import { NotFoundError } from '@core/errors';

export const validateGoal = (goal: Goal | null, userId: string) => {
  if (!goal || goal.userId !== userId) {
    throw new NotFoundError('Objetivo não encontrado ou não pertence ao usuário');
  }
};

export const validateUpdateGoal = (goal: Goal) => {
  if (!goal) {
    throw new NotFoundError('Erro ao atualizar objetivo');
  }
};

export const validateDeleteGoal = (deleted: boolean) => {
  if (!deleted) {
    throw new NotFoundError('Erro ao deletar objetivo');
  }
};

export const validateAddAmountToGoal = (updatedGoal: Goal) => {
  if (!updatedGoal) {
    throw new NotFoundError('Erro ao adicionar valor ao objetivo');
  }
};

export const validateGoalExists = (goal: Goal | null) => {
  if (!goal) {
    throw new NotFoundError('Objetivo não encontrado');
  }
};
