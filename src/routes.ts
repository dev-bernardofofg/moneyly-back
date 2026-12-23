import { Router } from 'express';
import { AuthRouters } from '@modules/auth';
import { BudgetRouter } from '@modules/budget';
import { CategoryRouter } from '@modules/category';
import savingsGoalRoutes from '@modules/goal/goal.router';
import { NotificationRouter } from '@modules/notification';
import { OverviewRouter } from '@modules/overview';
import { CompanyRouter, OvertimeRouter } from '@modules/overtime';
import { RecurringTransactionRouter } from '@modules/recurring-transaction';
import { SubscriptionRouter } from '@modules/subscription/subscription.router';
import transactionRoutes from '@modules/transaction/transaction.router';
import { UserRouters } from '@modules/user';
import { AccountRouter } from '@modules/account-management';
import { TransferRouter } from '@modules/transfer';

const router: Router = Router();

router.use('/auth', AuthRouters);
router.use('/user', UserRouters);
// Antes de /transactions e /recurring-transactions: senão a requisição passa pelos middlewares
// desses routers antes de chegar aqui.
router.use(SubscriptionRouter);
router.use('/transactions', transactionRoutes);
router.use('/categories', CategoryRouter);
router.use('/budgets', BudgetRouter);
router.use('/goals', savingsGoalRoutes);
router.use('/overview', OverviewRouter);
router.use('/recurring-transactions', RecurringTransactionRouter);
router.use('/notifications', NotificationRouter);
router.use('/companies', CompanyRouter);
router.use('/overtime', OvertimeRouter);
router.use('/accounts', AccountRouter);
router.use('/transfers', TransferRouter);

export default router;
