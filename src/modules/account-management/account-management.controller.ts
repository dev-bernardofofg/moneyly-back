import { BadRequestError } from '@core/errors';
import { ResponseHandler } from '@core/helpers/response-handler';
import { asyncHandler } from '@core/middlewares/async-handler';
import type { AuthRequest } from '@modules/auth/auth.types';
import {
  markBillPaidUseCase,
  unmarkBillPaidUseCase,
} from './use-cases/card-bill-payment.use-cases';
import { saveOpenBillUseCase } from './use-cases/card-open-bill.use-cases';
import {
  createAccountUseCase,
  deleteAccountUseCase,
  listAccountsUseCase,
  updateAccountUseCase,
} from './use-cases/account.use-cases';

export const listAccounts = asyncHandler<AuthRequest>(async (req, res) =>
  ResponseHandler.success(res, await listAccountsUseCase(req.user.id), 'Contas recuperadas')
);

export const createAccount = asyncHandler<AuthRequest>(async (req, res) =>
  ResponseHandler.created(res, await createAccountUseCase(req.user.id, req.body), 'Conta criada')
);

export const updateAccount = asyncHandler<AuthRequest>(async (req, res) => {
  const { id } = req.params;
  if (!id) throw new BadRequestError('ID da conta não fornecido');

  const account = await updateAccountUseCase(id, req.user.id, req.body);
  return ResponseHandler.success(res, account, 'Conta atualizada');
});

export const deleteAccount = asyncHandler<AuthRequest>(async (req, res) => {
  const { id } = req.params;
  if (!id) throw new BadRequestError('ID da conta não fornecido');

  await deleteAccountUseCase(id, req.user.id);
  return ResponseHandler.success(res, null, 'Conta removida');
});

export const saveOpenBill = asyncHandler<AuthRequest>(async (req, res) => {
  const { id } = req.params;
  if (!id) throw new BadRequestError('ID do cartão não fornecido');

  const bill = await saveOpenBillUseCase(req.user.id, id, req.body.amount);
  return ResponseHandler.success(res, bill, 'Fatura aberta informada');
});

export const markBillPaid = asyncHandler<AuthRequest>(async (req, res) => {
  const { id } = req.params;
  if (!id) throw new BadRequestError('ID do cartão não fornecido');

  const payment = await markBillPaidUseCase(req.user.id, id, req.body.dueDate);
  return ResponseHandler.success(res, payment, 'Fatura marcada como paga');
});

export const unmarkBillPaid = asyncHandler<AuthRequest>(async (req, res) => {
  const { id, dueDate } = req.params;
  if (!id || !dueDate) throw new BadRequestError('Cartão ou vencimento não fornecido');

  await unmarkBillPaidUseCase(req.user.id, id, dueDate);
  return ResponseHandler.success(res, null, 'Fatura voltou para pendente');
});
