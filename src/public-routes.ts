import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
// Import estático: o tsc copia o JSON para dist/ e o bundle da Vercel o inclui (readFileSync em
// runtime não era rastreado e /api-docs ficava vazio em produção).
import openApiDocument from '../openapi.json';

const publicRouter: Router = Router();

publicRouter.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'API is running',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
  });
});

publicRouter.use('/api-docs', swaggerUi.serve);
publicRouter.get(
  '/api-docs',
  swaggerUi.setup(openApiDocument, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Moneyly API Documentation',
  })
);

publicRouter.get('/api-docs.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(openApiDocument);
});

export { publicRouter };
