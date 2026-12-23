// Raiz de composição: os routers entram direto pelo arquivo. Fora dos index.ts para que os
// módulos que consomem a interface pública não carreguem Express nem a cadeia de rotas.
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { docsGate } from '@core/middlewares/docs-gate';
import { AuthRouters } from '@modules/auth/auth.router';
import { BudgetRouter } from '@modules/budget/budget.router';
import { CategoryRouter } from '@modules/category/category.router';
import savingsGoalRoutes from '@modules/goal/goal.router';
import { NotificationRouter } from '@modules/notification/notification.router';
import { OverviewRouter } from '@modules/overview/overview.router';
import CompanyRouter from '@modules/overtime/company.router';
import OvertimeRouter from '@modules/overtime/overtime.router';
import { RecurringTransactionRouter } from '@modules/recurring-transaction/recurring-transaction.router';
import { SubscriptionRouter } from '@modules/subscription/subscription.router';
import transactionRoutes from '@modules/transaction/transaction.router';
import { UserRouters } from '@modules/user/user.router';
import { AccountRouter } from '@modules/account-management/account-management.router';
import { TransferRouter } from '@modules/transfer/transfer.router';
// Import estático: o tsc copia o JSON para dist/ e o bundle da Vercel o inclui (readFileSync em
// runtime não era rastreado e /api-docs ficava vazio em produção).
import openApiDocument from '../openapi.json';

const router: Router = Router();

router.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'API is running',
    timestamp: new Date().toISOString(),
  });
});

router.use(['/api-docs', '/api-docs.json'], docsGate);

router.use('/api-docs', swaggerUi.serve);
router.get(
  '/api-docs',
  swaggerUi.setup(openApiDocument, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Moneyly API Documentation',
  })
);

router.get('/api-docs.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(openApiDocument);
});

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
