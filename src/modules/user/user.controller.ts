import { spMidnight } from '@core/helpers/dates';
import { ResponseHandler } from '@core/helpers/response-handler';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth/auth.types';
import { financialPeriodService } from '@modules/financial-period';
import { startFinancialPeriodUseCase } from './use-cases/start-financial-period.use-case';
import { updateFinancialPeriodUseCase } from './use-cases/update-financial-period.use-case';
import { updateIncomeAndPeriodUseCase } from './use-cases/update-income-and-period.use-case';
import { NotFoundError } from '@core/errors';
import { DEFAULT_FINANCIAL_DAY_END, DEFAULT_FINANCIAL_DAY_START } from './user.constants';

export const getMe = asyncHandler<AuthRequest>(async (req, res) => {
  const { id, name, email, financialDayStart, financialDayEnd, firstAccess, createdAt } = req.user;
  let dayStart = DEFAULT_FINANCIAL_DAY_START;
  if (financialDayStart != null) dayStart = financialDayStart;
  let dayEnd = DEFAULT_FINANCIAL_DAY_END;
  if (financialDayEnd != null) dayEnd = financialDayEnd;

  return ResponseHandler.success(
    res,
    {
      id,
      name,
      email,
      financialDayStart: dayStart,
      financialDayEnd: dayEnd,
      firstAccess,
      createdAt,
    },
    'Dados do usuário recuperados com sucesso'
  );
});

export const updateFinancialPeriod = asyncHandler<AuthRequest>(async (req, res) => {
  const { financialDayStart, financialDayEnd } = req.body;
  await updateFinancialPeriodUseCase(req.user.id, financialDayStart, financialDayEnd);
  return ResponseHandler.success(
    res,
    { financialDayStart, financialDayEnd, firstAccess: false },
    'Período financeiro atualizado com sucesso'
  );
});

// Configuração inicial: período + fim do firstAccess (a renda vem das entradas lançadas).
export const updateIncomeAndPeriod = asyncHandler<AuthRequest>(async (req, res) => {
  const { financialDayStart, financialDayEnd } = req.body;
  await updateIncomeAndPeriodUseCase(req.user.id, financialDayStart, financialDayEnd);
  return ResponseHandler.success(
    res,
    { financialDayStart, financialDayEnd, firstAccess: false },
    'Período financeiro configurado com sucesso'
  );
});

export const getFinancialPeriods = asyncHandler<AuthRequest>(async (req, res) => {
  const periods = await financialPeriodService.getUserPeriods(req.user.id);
  return ResponseHandler.success(res, periods, 'Períodos financeiros recuperados com sucesso');
});

export const startFinancialPeriod = asyncHandler<AuthRequest>(async (req, res) => {
  const { startDate, expectedEnd } = req.body;
  const open = await startFinancialPeriodUseCase(req.user.id, {
    startDate: spMidnight(startDate),
    expectedEnd: spMidnight(expectedEnd),
  });
  return ResponseHandler.success(res, open, 'Período atual definido com sucesso');
});

export const closeFinancialPeriod = asyncHandler<AuthRequest>(async (req, res) => {
  const { lastDay, expectedEnd } = req.body;
  const result = await financialPeriodService.closePeriod(req.user.id, {
    lastDay: spMidnight(lastDay),
    expectedEnd: spMidnight(expectedEnd),
  });
  return ResponseHandler.success(res, result, 'Período financeiro fechado com sucesso');
});

export const adjustFinancialPeriodExpectedEnd = asyncHandler<AuthRequest>(async (req, res) => {
  const { expectedEnd } = req.body;
  const open = await financialPeriodService.adjustExpectedEnd(req.user.id, spMidnight(expectedEnd));
  return ResponseHandler.success(res, open, 'Data prevista atualizada com sucesso');
});

export const reopenFinancialPeriod = asyncHandler<AuthRequest>(async (req, res) => {
  const open = await financialPeriodService.reopenPeriod(req.user.id);
  return ResponseHandler.success(res, open, 'Fechamento desfeito com sucesso');
});

export const getFinancialPeriodById = asyncHandler<AuthRequest>(async (req, res) => {
  const { periodId } = req.params;
  if (!periodId) return ResponseHandler.badRequest(res, 'ID do período não informado');

  const period = await financialPeriodService.getPeriodById(periodId, req.user.id);
  if (!period) throw new NotFoundError('Período financeiro não encontrado');
  return ResponseHandler.success(res, period, 'Período financeiro recuperado com sucesso');
});
