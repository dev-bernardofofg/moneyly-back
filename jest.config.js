/** @type {import('ts-jest').JestConfigWithTsJest} */

const base = {
  testEnvironment: 'node',
  transform: {
    // 151002: aviso do ts-jest para module nodenext fora de isolatedModules (só informativo)
    '^.+\\.tsx?$': ['ts-jest', { diagnostics: { ignoreCodes: [151002] } }],
  },
  moduleNameMapper: {
    '^@core/(.*)$': '<rootDir>/src/core/$1',
    '^@modules/(.*)$': '<rootDir>/src/modules/$1',
    '^@infra/(.*)$': '<rootDir>/src/infra/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
};

module.exports = {
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/scripts/**',
    '!src/infra/db/seed.ts',
  ],
  coverageDirectory: 'coverage',
  // Piso por pasta de risco, só vale com --coverage (pnpm test:coverage). Abaixo do medido de
  // propósito: o objetivo é impedir regressão, não perseguir número.
  coverageThreshold: {
    './src/core/middlewares/': { statements: 90, branches: 85 },
    './src/modules/auth/': { statements: 70, branches: 40 },
    './src/modules/financial-period/': { statements: 85, branches: 75 },
  },
  coverageReporters: ['text', 'lcov', 'html'],
  projects: [
    {
      ...base,
      displayName: 'unit',
      testMatch: ['<rootDir>/__tests__/unit/**/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/jest.unit-setup.ts'],
    },
    {
      ...base,
      displayName: 'integration',
      testMatch: ['<rootDir>/__tests__/integration/**/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
      globalSetup: '<rootDir>/jest.global-setup.ts',
    },
  ],
};
