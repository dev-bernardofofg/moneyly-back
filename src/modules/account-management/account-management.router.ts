import { Router } from 'express';
import { validateBody, validateParams } from '@core/middlewares/validate';
import { idParamSchema } from '@core/schemas/id-param.schema';
import { authenticateUser } from '@modules/auth/middlewares/auth';
import {
  createAccount,
  deleteAccount,
  listAccounts,
  markBillPaid,
  saveOpenBill,
  unmarkBillPaid,
  updateAccount,
} from './account-management.controller';
import {
  billPaymentParamsSchema,
  createAccountSchema,
  markBillPaidSchema,
  openBillSchema,
  updateAccountSchema,
} from './schemas/account.schema';

const AccountRouter: Router = Router();

AccountRouter.use(authenticateUser);

AccountRouter.get('/', listAccounts);

AccountRouter.post('/', validateBody(createAccountSchema), createAccount);

AccountRouter.put(
  '/:id',
  validateParams(idParamSchema),
  validateBody(updateAccountSchema),
  updateAccount
);

AccountRouter.delete('/:id', validateParams(idParamSchema), deleteAccount);

AccountRouter.put(
  '/:id/open-bill',
  validateParams(idParamSchema),
  validateBody(openBillSchema),
  saveOpenBill
);

AccountRouter.post(
  '/:id/bill-payment',
  validateParams(idParamSchema),
  validateBody(markBillPaidSchema),
  markBillPaid
);

AccountRouter.delete(
  '/:id/bill-payment/:dueDate',
  validateParams(billPaymentParamsSchema),
  unmarkBillPaid
);

export { AccountRouter };
