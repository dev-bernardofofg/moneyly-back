import { readdirSync } from 'node:fs';
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Padrões de código do dono (padroes-codigo.md). Ficam em warn até zerar o backlog; depois virar error.
const STYLE_RULES = [
  {
    selector: 'SpreadElement > ConditionalExpression, SpreadElement > LogicalExpression',
    message: 'Não usar spread/rest com ternário: crie o objeto e atribua com if.',
  },
  { selector: "LogicalExpression[operator='??']", message: 'Usar if em vez de ??.' },
  {
    selector: 'Property > AwaitExpression',
    message: 'Não usar await direto dentro de objeto: resolva antes em uma variável.',
  },
  {
    selector: "NewExpression[callee.name='Date']",
    message: 'Usar a lib de data do repo (date-fns) em vez de new Date.',
  },
];

const TYPE_LOCATION_RULES = [
  {
    selector: 'TSInterfaceDeclaration, TSTypeAliasDeclaration',
    message:
      'Interface/type deve ficar em um arquivo de tipos (*.interface.ts, *.types.ts, I*.ts ou types/).',
  },
  { selector: 'TSTypeLiteral', message: 'Não usar interface anônima: crie uma interface nomeada.' },
];

const CLASS_ONLY_RULES = [
  {
    selector:
      'Program > FunctionDeclaration, Program > VariableDeclaration, Program > ExportNamedDeclaration > FunctionDeclaration, Program > ExportNamedDeclaration > VariableDeclaration',
    message:
      'Sem function/const fora da classe: mova para *.constant.ts, *.util.ts, *.mapper.ts ou método privado.',
  },
];

const UTIL_ONLY_FUNCTIONS_RULES = [
  {
    selector:
      'Program > VariableDeclaration, Program > ExportNamedDeclaration > VariableDeclaration',
    message: 'Sem const solta em util: mova para *.constant.ts.',
  },
];

const MAGIC_NUMBERS = [
  'warn',
  { ignore: [-1, 0, 1], ignoreEnums: true, ignoreDefaultValues: true, ignoreTypeIndexes: true },
];

const INTERFACE_NAMING = [
  'warn',
  { selector: 'interface', format: ['PascalCase'], custom: { regex: '^I[A-Z]', match: true } },
];

const BACKEND_CLASS_FILES = [
  'src/**/*.repository.ts',
  'src/**/*.service.ts',
  'src/**/*.use-case.ts',
  'src/**/*.processor.ts',
  'src/**/*.controller.ts',
  'src/**/*.register.ts',
  'src/**/*.mapper.ts',
];

const UTIL_FILES = ['src/**/*.util.ts', 'src/**/utils/**/*.ts'];

// Este repo guarda tipos também em *.types.ts e repositories/I*.ts, além do *.interface.ts canônico.
const TYPE_FILES = [
  'src/**/*.interface.ts',
  'src/**/*.types.ts',
  'src/**/repositories/I*.ts',
  'src/**/types/**',
  'src/**/*.d.ts',
];

const houseRules = [
  {
    files: ['src/**/*.ts'],
    ignores: TYPE_FILES,
    rules: {
      'no-restricted-syntax': ['warn', ...STYLE_RULES, ...TYPE_LOCATION_RULES],
      '@typescript-eslint/consistent-type-definitions': ['warn', 'interface'],
      '@typescript-eslint/naming-convention': INTERFACE_NAMING,
    },
  },
  {
    files: TYPE_FILES,
    rules: {
      'no-restricted-syntax': ['warn', ...STYLE_RULES],
      '@typescript-eslint/naming-convention': INTERFACE_NAMING,
    },
  },
  {
    files: UTIL_FILES,
    rules: {
      'no-restricted-syntax': [
        'warn',
        ...STYLE_RULES,
        ...TYPE_LOCATION_RULES,
        ...UTIL_ONLY_FUNCTIONS_RULES,
      ],
    },
  },
  {
    files: BACKEND_CLASS_FILES,
    rules: {
      'no-restricted-syntax': ['warn', ...STYLE_RULES, ...TYPE_LOCATION_RULES, ...CLASS_ONLY_RULES],
      '@typescript-eslint/no-magic-numbers': MAGIC_NUMBERS,
    },
  },
  {
    files: BACKEND_CLASS_FILES,
    ignores: ['src/**/*.repository.ts'],
    rules: {
      'no-restricted-imports': [
        'warn',
        {
          patterns: [
            {
              group: ['**/redis.provider'],
              message: 'Não usar provider de infra direto: acesse por um repository/adapter.',
            },
          ],
        },
      ],
    },
  },
];

const REDIS_PATTERN = {
  group: ['**/redis.provider'],
  message: 'Não usar provider de infra direto: acesse por um repository/adapter.',
};

// No flat config o último bloco que casa substitui as opções da regra inteira (não soma). Por isso
// cada arquivo cai em um único bloco, que já lista todos os módulos de fora, e o bloco dos arquivos
// de classe repete o padrão do Redis.
const MODULES = readdirSync('src/modules', { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const boundaryPatterns = (own) =>
  MODULES.filter((name) => name !== own).map((name) => ({
    group: [`@modules/${name}/*`, `@modules/${name}/**`],
    message: `Importar de @modules/${name} (index.ts), não de arquivo interno do módulo.`,
  }));

const boundaryRule = (own, extra = []) => ({
  'no-restricted-imports': ['warn', { patterns: [...boundaryPatterns(own), ...extra] }],
});

const MODULE_BOUNDARY_RULES = [
  {
    files: ['src/**/*.ts'],
    ignores: ['src/modules/**'],
    rules: boundaryRule(''),
  },
  {
    files: BACKEND_CLASS_FILES,
    ignores: ['src/**/*.repository.ts', 'src/modules/**'],
    rules: boundaryRule('', [REDIS_PATTERN]),
  },
  ...MODULES.flatMap((name) => [
    {
      files: [`src/modules/${name}/**/*.ts`],
      rules: boundaryRule(name),
    },
    {
      files: BACKEND_CLASS_FILES.map((glob) => glob.replace('src/**', `src/modules/${name}/**`)),
      ignores: ['src/**/*.repository.ts'],
      rules: boundaryRule(name, [REDIS_PATTERN]),
    },
  ]),
];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'graphify-out/**',
      '.vercel/**',
      'api/**',
      'jest.config.js',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    // env.ts loga antes do logger existir; logger é o wrapper do console; seed e scripts são CLIs.
    files: [
      'src/core/config/env.ts',
      'src/core/lib/logger.ts',
      'src/modules/category/seed-categories.ts',
      'src/scripts/**',
    ],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['__tests__/**', 'jest.*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  ...houseRules,
  ...MODULE_BOUNDARY_RULES,
  {
    // Raiz de composição: monta os routers e os paths do OpenAPI pelo arquivo de cada módulo.
    files: ['src/routes.ts', 'src/core/openapi/generate.ts'],
    rules: { 'no-restricted-imports': 'off' },
  }
);
