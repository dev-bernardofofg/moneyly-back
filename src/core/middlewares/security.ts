import cors, { CorsOptionsDelegate } from 'cors';
import express, { Request } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from '../config/env';
import { ForbiddenError } from '../errors';
import { ResponseHandler } from '../helpers/response-handler';
import {
  API_RATE_LIMIT_MESSAGE,
  AUTH_RATE_LIMIT_MAX,
  AUTH_RATE_LIMIT_MESSAGE,
  RATE_LIMITED_STATUS,
  REFRESH_RATE_LIMIT_MAX,
  SIGN_IN_IP_RATE_LIMIT_MAX,
} from './security.constants';
import { isOriginlessPublicRequest, readEmail } from './security.util';
import { CorsCallback, IRateLimitOptions } from './security.types';

const buildRateLimit = (options: IRateLimitOptions) =>
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      ResponseHandler.error(res, options.message, undefined, RATE_LIMITED_STATUS);
    },
    ...options,
  });

// Um limitador por rota de auth: com um contador só, refresh legítimo gastava a cota do login.
// O contador é em memória, por instância serverless; um store compartilhado ainda é necessário.
export const signInRateLimit = buildRateLimit({
  max: AUTH_RATE_LIMIT_MAX,
  message: AUTH_RATE_LIMIT_MESSAGE,
  // IP + e-mail: quem erra a senha de uma conta não bloqueia as outras contas do mesmo NAT,
  // e um terceiro não tranca o dono só por conhecer o e-mail dele (a chave inclui o IP).
  keyGenerator: (req) => `${req.ip}|${readEmail(req)}`,
  skipSuccessfulRequests: true,
});

// Teto por IP somando todos os e-mails testados: a chave IP+e-mail sozinha deixaria um IP
// tentar 10 senhas em cada conta.
export const signInIpRateLimit = buildRateLimit({
  max: SIGN_IN_IP_RATE_LIMIT_MAX,
  message: AUTH_RATE_LIMIT_MESSAGE,
  skipSuccessfulRequests: true,
});

export const signUpRateLimit = buildRateLimit({
  max: AUTH_RATE_LIMIT_MAX,
  message: AUTH_RATE_LIMIT_MESSAGE,
});

export const googleRateLimit = buildRateLimit({
  max: AUTH_RATE_LIMIT_MAX,
  message: AUTH_RATE_LIMIT_MESSAGE,
});

export const refreshRateLimit = buildRateLimit({
  max: REFRESH_RATE_LIMIT_MAX,
  message: API_RATE_LIMIT_MESSAGE,
});

// Rate limiting geral para a API
export const apiRateLimit = buildRateLimit({
  max: env.RATE_LIMIT_MAX,
  message: API_RATE_LIMIT_MESSAGE,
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

// Health check e Swagger passam sem Origin, mas seguem com helmet, rate limit e CORS normal
export const corsDelegate: CorsOptionsDelegate<Request> = (req, callback) => {
  if (isOriginlessPublicRequest(req)) return callback(null, { ...corsOptions, origin: true });
  callback(null, corsOptions);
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
  app.use(cors(corsDelegate));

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
