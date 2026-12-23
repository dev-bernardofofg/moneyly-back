import dotenv from 'dotenv';
import { parseAllowedOrigins } from './origins.util';
import { findWeakSecretProblem } from './secret.util';

// Carregar variáveis de ambiente
dotenv.config();

const NODE_ENV = process.env.NODE_ENV || 'development';

// Validação das variáveis obrigatórias (sempre, sem fallback inseguro)
const requiredEnvVars = ['DATABASE_URL', 'JWT_SECRET'] as const;
const missingEnvVars = requiredEnvVars.filter((envVar) => !process.env[envVar]);

if (missingEnvVars.length > 0) {
  console.error('❌ Variáveis de ambiente obrigatórias não encontradas:', missingEnvVars);
  if (NODE_ENV === 'production') {
    process.exit(1);
  }
}

// Em produção não dá para ver o valor: segredo de exemplo derruba o boot, segredo curto só avisa
// para não tirar a API do ar por uma configuração que hoje funciona.
const secretProblem = findWeakSecretProblem(process.env.JWT_SECRET || '');
if (process.env.JWT_SECRET && secretProblem && NODE_ENV === 'production') {
  if (secretProblem === 'placeholder') {
    console.error('❌ JWT_SECRET é um valor de exemplo.');
    process.exit(1);
  }
  console.warn('⚠️ JWT_SECRET tem menos de 32 caracteres: gere um segredo aleatório maior.');
}

// Configuração das variáveis de ambiente
export const env = {
  // Configurações do servidor
  PORT: process.env.PORT || 5000,
  NODE_ENV,

  // Configurações do banco de dados
  DATABASE_URL: process.env.DATABASE_URL || '',

  // Configurações JWT
  JWT_SECRET: process.env.JWT_SECRET || '',

  // Pepper do HMAC dos refresh tokens. Sem a variável usa o JWT_SECRET, como antes.
  // Definir ou trocar o valor invalida todos os refresh tokens (todo mundo precisa entrar de novo).
  REFRESH_TOKEN_PEPPER: process.env.REFRESH_TOKEN_PEPPER || process.env.JWT_SECRET || '',

  // Configurações do Google OAuth
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',

  // Swagger e openapi.json públicos. Em produção ficam fora do ar (404) salvo com 'true'.
  API_DOCS_ENABLED: process.env.API_DOCS_ENABLED === 'true',

  // Criação de conta (e-mail ou Google). Fechada se a variável não for exatamente 'true'.
  SIGN_UP_ENABLED: process.env.SIGN_UP_ENABLED === 'true',

  // Firebase Admin (push notifications) — opcional: sem isso o app roda
  // normalmente, só não envia push. A chave privada vem do JSON da service
  // account, com as quebras de linha escapadas como \n no .env.
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID || '',
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL || '',
  FIREBASE_PRIVATE_KEY: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),

  // Segredo do Vercel Cron (GET /internal/cron/daily). Sem ele o endpoint recusa tudo.
  CRON_SECRET: process.env.CRON_SECRET || '',

  // Configurações de CORS
  ALLOWED_ORIGINS: parseAllowedOrigins(process.env.ALLOWED_ORIGINS),

  // Configurações de rate limiting
  RATE_LIMIT_WINDOW_MS: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutos
  RATE_LIMIT_MAX: parseInt(process.env.RATE_LIMIT_MAX || '100'),

  // Configurações de timeout
  REQUEST_TIMEOUT: parseInt(process.env.REQUEST_TIMEOUT || '30000'), // 30 segundos
};

// Log das configurações (sem dados sensíveis). Calado nos testes: cada worker importa este módulo.
if (NODE_ENV !== 'test') {
  console.log('🔧 Configurações carregadas:', {
    NODE_ENV: env.NODE_ENV,
    PORT: env.PORT,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
    DATABASE_URL: env.DATABASE_URL ? '✅ Configurado' : '❌ Não configurado',
    JWT_SECRET: env.JWT_SECRET ? '✅ Configurado' : '❌ Não configurado',
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID ? '✅ Configurado' : '❌ Não configurado',
    FIREBASE: env.FIREBASE_PROJECT_ID ? '✅ Configurado' : '⚠️ Push desabilitado',
  });
}
