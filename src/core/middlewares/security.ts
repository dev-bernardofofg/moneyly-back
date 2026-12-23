import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from '../config/env';
import { ForbiddenError } from '../errors';
import { CorsCallback } from './security.types';

// Rate limiting para endpoints de autenticação
export const authRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: 10,
  message: {
    error: 'Muitas tentativas de login. Tente novamente em 15 minutos.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Rate limiting geral para a API
export const apiRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  message: {
    error: 'Muitas requisições. Tente novamente em 15 minutos.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Configuração CORS segura
export const corsOptions = {
  origin: function (origin: string | undefined, callback: CorsCallback) {
    // Sem origin: aceitar apenas fora de produção (Postman, curl em dev)
    if (!origin) {
      if (env.NODE_ENV !== 'production') return callback(null, true);
      return callback(new ForbiddenError('Origem não permitida'));
    }

    if (env.ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new ForbiddenError('Origem não permitida'));
    }
  },
  credentials: true,
  optionsSuccessStatus: 200,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
};

// Middleware de segurança principal
export const securityMiddleware = (app: express.Application) => {
  // Atrás do proxy da Vercel o IP real vem em X-Forwarded-For. Sem isso o rate limit agrupa
  // todos os usuários pelo IP do proxy.
  app.set('trust proxy', 1);

  // Headers de segurança com Helmet
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
      crossOriginEmbedderPolicy: false, // Desabilitar se necessário para CORS
    })
  );

  // CORS configurado
  app.use(cors(corsOptions));

  // Rate limiting geral
  app.use(apiRateLimit);

  // Remover headers que podem expor informações
  app.disable('x-powered-by');

  // Configurar timeout para requisições
  app.use((req, res, next) => {
    req.setTimeout(env.REQUEST_TIMEOUT);
    res.setTimeout(env.REQUEST_TIMEOUT);
    next();
  });
};
