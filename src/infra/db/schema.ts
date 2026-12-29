import { relations, sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  decimal,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  ACCOUNT_TYPES,
  BILL_PAYMENT_SOURCES,
  FORECAST_CONFIDENCES,
  NOTIFICATION_SEVERITIES,
  NOTIFICATION_TYPES,
  RECURRING_FREQUENCIES,
  TRANSACTION_TYPES,
} from './schema.constants';
import { inList } from './schema.util';

// Tabela de usuários
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    password: text('password'), // Tornando opcional para suportar OAuth
    googleId: text('google_id').unique(), // ID único do Google
    avatar: text('avatar'), // URL do avatar do Google
    financialDayStart: integer('financial_day_start').default(1), // Dia do mês que inicia o período financeiro
    financialDayEnd: integer('financial_day_end').default(31), // Dia do mês que termina o período financeiro
    firstAccess: boolean('first_access').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'users_financial_day_start_check',
      sql`${table.financialDayStart} is null or ${table.financialDayStart} between 1 and 31`
    ),
    check(
      'users_financial_day_end_check',
      sql`${table.financialDayEnd} is null or ${table.financialDayEnd} between 1 and 31`
    ),
  ]
);

// Tabela de transações
export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: TRANSACTION_TYPES }).notNull(),
    title: text('title').notNull(),
    amount: integer('amount').notNull(),
    // no action (não cascade): apagar categoria em uso falha em vez de levar o histórico junto.
    // Não usar restrict: apagar o usuário cascateia para categorias e lançamentos no mesmo comando.
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'no action' }),
    // ← NOVO CAMPO
    periodId: uuid('period_id').references(() => financialPeriods.id, {
      onDelete: 'cascade',
    }),
    recurringTransactionId: uuid('recurring_transaction_id'),
    overtimeRecordId: uuid('overtime_record_id').references((): AnyPgColumn => overtimeRecords.id, {
      onDelete: 'set null',
    }),
    // De onde o dinheiro saiu (conta corrente ou cartão). Ver specs/features/12-accounts-and-cards.md.
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    // Identificador do extrato importado (banco:conta:FITID); nulo em lançamento manual.
    externalId: text('external_id'),
    // Chave que o cliente gera por envio: o reenvio devolve a linha em vez de duplicar. Nulo sem chave.
    idempotencyKey: text('idempotency_key'),
    description: text('description'),
    date: timestamp('date').defaultNow().notNull(),
    // Vencimento da fatura que recebeu a compra; nulo fora de cartão com fechamento e vencimento.
    billDueDate: timestamp('bill_due_date'),
    tags: text('tags').array().notNull().default([]),
    // Título escrito pela pessoa num lançamento importado: a lista não o troca pelo nome limpo.
    titleEdited: boolean('title_edited').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    unique('transactions_user_external_id_unique').on(table.userId, table.externalId),
    unique('transactions_user_idempotency_key_unique').on(table.userId, table.idempotencyKey),
    index('transactions_account_id_idx').on(table.accountId),
    index('transactions_user_date_idx').on(table.userId, table.date),
    index('transactions_period_id_idx').on(table.periodId),
    index('transactions_category_id_idx').on(table.categoryId),
    index('transactions_recurring_transaction_id_idx')
      .on(table.recurringTransactionId)
      .where(sql`${table.recurringTransactionId} is not null`),
    index('transactions_overtime_record_id_idx')
      .on(table.overtimeRecordId)
      .where(sql`${table.overtimeRecordId} is not null`),
    // Nome curto de propósito: o gerado passa de 63 caracteres e o Postgres o trunca.
    foreignKey({
      name: 'transactions_recurring_fk',
      columns: [table.recurringTransactionId],
      foreignColumns: [recurringTransactions.id],
    }).onDelete('set null'),
    check('transactions_amount_check', sql`${table.amount} > 0`),
    check('transactions_type_check', inList(table.type, TRANSACTION_TYPES)),
  ]
);

// Contas e cartões (F12). closingDay/dueDay só existem em credit_card.
export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type', { enum: ACCOUNT_TYPES }).notNull(),
    closingDay: integer('closing_day'),
    dueDay: integer('due_day'),
    creditLimit: integer('credit_limit'), // Centavos; só cartão. Null = não informado.
    // Centavos. Saldo da conta corrente na data informada; transações anteriores já estão nele.
    openingBalance: integer('opening_balance').default(0).notNull(),
    openingBalanceDate: timestamp('opening_balance_date'),
    // Último dia coberto por extrato importado; null = nunca importou.
    dataThrough: timestamp('data_through'),
    // Período do último arquivo confirmado. Ao contrário de dataThrough, recua se o arquivo for
    // mais antigo. dueDate só existe quando o último arquivo foi fatura em PDF.
    lastImportFrom: timestamp('last_import_from'),
    lastImportThrough: timestamp('last_import_through'),
    lastImportDueDate: timestamp('last_import_due_date'),
    // Identificador da conta no arquivo bancário (ex.: ACCTID do OFX).
    statementKey: text('statement_key'),
    // Só caixinha: quanto do CDI rende, em pontos (100 = 100% do CDI). Null = sem estimativa.
    cdiPercent: integer('cdi_percent'),
    isDefault: boolean('is_default').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('accounts_user_default_unique')
      .on(table.userId)
      .where(sql`${table.isDefault}`),
    uniqueIndex('accounts_user_statement_key_unique')
      .on(table.userId, table.statementKey)
      .where(sql`${table.statementKey} is not null`),
    index('accounts_user_id_idx').on(table.userId),
    // Só contas ativas: desativar libera o nome, como validateUniqueAccountName já faz.
    uniqueIndex('accounts_user_name_unique')
      .on(table.userId, sql`lower(${table.name})`)
      .where(sql`${table.isActive}`),
    check('accounts_type_check', inList(table.type, ACCOUNT_TYPES)),
    check(
      'accounts_closing_day_check',
      sql`${table.closingDay} is null or ${table.closingDay} between 1 and 31`
    ),
    check(
      'accounts_due_day_check',
      sql`${table.dueDay} is null or ${table.dueDay} between 1 and 31`
    ),
    check(
      'accounts_card_days_check',
      sql`${table.type} <> 'credit_card' or (${table.closingDay} is not null and ${table.dueDay} is not null)`
    ),
  ]
);

// Dinheiro movido entre contas correntes do usuário: não é receita nem despesa.
// external_id de cada ponta impede reimportar a linha do extrato como transação.
export const transfers = pgTable(
  'transfers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    fromAccountId: uuid('from_account_id')
      .notNull()
      .references(() => accounts.id),
    toAccountId: uuid('to_account_id')
      .notNull()
      .references(() => accounts.id),
    amount: integer('amount').notNull(), // centavos
    date: timestamp('date').notNull(),
    description: text('description'),
    fromExternalId: text('from_external_id'),
    toExternalId: text('to_external_id'),
    // Chave que o cliente gera por envio: o reenvio devolve a linha em vez de duplicar. Nulo sem chave.
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('transfers_user_date_idx').on(table.userId, table.date),
    uniqueIndex('transfers_user_from_external_unique').on(table.userId, table.fromExternalId),
    uniqueIndex('transfers_user_to_external_unique').on(table.userId, table.toExternalId),
    unique('transfers_user_idempotency_key_unique').on(table.userId, table.idempotencyKey),
    check('transfers_amount_check', sql`${table.amount} > 0`),
    check('transfers_distinct_accounts_check', sql`${table.fromAccountId} <> ${table.toAccountId}`),
  ]
);

// Linha do extrato que paga fatura: não é despesa, mas tira dinheiro da conta corrente.
export const billPaymentOutflows = pgTable(
  'bill_payment_outflows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    amount: integer('amount').notNull(), // centavos
    date: timestamp('date').notNull(),
    externalId: text('external_id').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bill_payment_outflows_user_external_unique').on(table.userId, table.externalId),
    check('bill_payment_outflows_amount_check', sql`${table.amount} > 0`),
  ]
);

// CDI diário da série 12 do SGS (% ao dia). Só tem dia útil; global, não é por usuário.
export const cdiRates = pgTable('cdi_rates', {
  date: timestamp('date').primaryKey(),
  rate: decimal('rate', { precision: 12, scale: 8 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Fatura paga: uma linha por cartão e vencimento. Ausente = pendente.
export const cardBillPayments = pgTable(
  'card_bill_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    dueDate: timestamp('due_date').notNull(),
    source: text('source', { enum: BILL_PAYMENT_SOURCES }).notNull(),
    paidAt: timestamp('paid_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('card_bill_payments_account_due_unique').on(table.accountId, table.dueDate),
    index('card_bill_payments_user_id_idx').on(table.userId),
    check('card_bill_payments_source_check', inList(table.source, BILL_PAYMENT_SOURCES)),
  ]
);

// Quanto o usuário disse faltar pagar da fatura: uma linha por cartão e vencimento.
export const cardOpenBills = pgTable(
  'card_open_bills',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id),
    dueDate: timestamp('due_date').notNull(),
    amount: integer('amount').notNull(), // centavos
    // Parte de `amount` que veio da fatura anterior: é devida nesta, mas já foi gasto naquela.
    carriedAmount: integer('carried_amount').notNull().default(0),
    informedAt: timestamp('informed_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('card_open_bills_account_due_unique').on(table.accountId, table.dueDate),
    index('card_open_bills_user_id_idx').on(table.userId),
    check('card_open_bills_amount_check', sql`${table.amount} >= 0`),
    check('card_open_bills_carried_amount_check', sql`${table.carriedAmount} >= 0`),
  ]
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }), // Tornando opcional para categorias globais
    name: text('name').notNull(),
    isGlobal: boolean('is_global').default(false).notNull(), // Nova coluna para categorias globais
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    // Globais têm user_id nulo, e nulos são distintos no unique: o índice só vale para categorias próprias.
    uniqueIndex('categories_user_name_unique').on(table.userId, sql`lower(${table.name})`),
    uniqueIndex('categories_global_name_unique')
      .on(sql`lower(${table.name})`)
      .where(sql`${table.isGlobal}`),
  ]
);

// Nova tabela para controlar preferências de categorias globais por usuário
export const userCategoryPreferences = pgTable(
  'user_category_preferences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    isVisible: boolean('is_visible').default(true).notNull(), // Se a categoria global deve ser visível para o usuário
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_category_preferences_user_category_unique').on(
      table.userId,
      table.categoryId
    ),
  ]
);

// Tabela de orçamentos por categoria
export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'no action' }),
    monthlyLimit: integer('monthly_limit').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('budgets_user_category_unique').on(table.userId, table.categoryId)]
);

// Tabela de objetivos de poupança
export const goals = pgTable(
  'goals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    targetAmount: integer('target_amount').notNull(),
    currentAmount: integer('current_amount').default(0),
    targetDate: timestamp('target_date').notNull(),
    startDate: timestamp('start_date').defaultNow().notNull(),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('goals_user_id_idx').on(table.userId)]
);

// Tabela de marcos de progresso dos objetivos
export const goalMilestones = pgTable(
  'goal_milestones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    percentage: integer('percentage').notNull(), // 25, 50, 75, 100
    amount: integer('amount').notNull(),
    isReached: boolean('is_reached').default(false),
    reachedAt: timestamp('reached_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('goal_milestones_goal_id_idx').on(table.goalId)]
);

// Tabela de períodos financeiros
export const financialPeriods = pgTable(
  'financial_periods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    startDate: timestamp('start_date').notNull(),
    endDate: timestamp('end_date').notNull(),
    // Data prevista de fim: só o período aberto tem. A anterior serve para desfazer o fechamento.
    expectedEnd: timestamp('expected_end'),
    previousExpectedEnd: timestamp('previous_expected_end'),
    isActive: boolean('is_active').default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    userStartEndUnique: unique('financial_periods_user_start_end_unique').on(
      table.userId,
      table.startDate,
      table.endDate
    ),
    endAfterStartCheck: check(
      'financial_periods_end_after_start_check',
      sql`${table.endDate} >= ${table.startDate}`
    ),
  })
);

export const freeBalanceSnapshots = pgTable(
  'free_balance_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Meia-noite de São Paulo: outro horário criaria uma segunda linha no mesmo dia.
    day: timestamp('day').notNull(),
    total: integer('total').notNull(), // centavos
    confidence: text('confidence', { enum: FORECAST_CONFIDENCES }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('free_balance_snapshots_user_day_unique').on(table.userId, table.day),
    check(
      'free_balance_snapshots_confidence_check',
      inList(table.confidence, FORECAST_CONFIDENCES)
    ),
  ]
);

// Relacionamentos
export const usersRelations = relations(users, ({ many }) => ({
  transactions: many(transactions),
  categories: many(categories),
  budgets: many(budgets),
  goals: many(goals),
  categoryPreferences: many(userCategoryPreferences),
  financialPeriods: many(financialPeriods),
  refreshTokens: many(refreshTokens),
  recurringTransactions: many(recurringTransactions),
  companies: many(companies),
  overtimeRecords: many(overtimeRecords),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
  }),
  period: one(financialPeriods, {
    fields: [transactions.periodId],
    references: [financialPeriods.id],
  }),
  recurringTransaction: one(recurringTransactions, {
    fields: [transactions.recurringTransactionId],
    references: [recurringTransactions.id],
  }),
  overtimeRecord: one(overtimeRecords, {
    fields: [transactions.overtimeRecordId],
    references: [overtimeRecords.id],
  }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  user: one(users, {
    fields: [categories.userId],
    references: [users.id],
  }),
  transactions: many(transactions),
  budgets: many(budgets),
  userPreferences: many(userCategoryPreferences),
}));

export const categoryBudgetsRelations = relations(budgets, ({ one }) => ({
  user: one(users, {
    fields: [budgets.userId],
    references: [users.id],
  }),
  category: one(categories, {
    fields: [budgets.categoryId],
    references: [categories.id],
  }),
}));

export const goalsRelations = relations(goals, ({ one, many }) => ({
  user: one(users, {
    fields: [goals.userId],
    references: [users.id],
  }),
  milestones: many(goalMilestones),
}));

export const goalMilestonesRelations = relations(goalMilestones, ({ one }) => ({
  goal: one(goals, {
    fields: [goalMilestones.goalId],
    references: [goals.id],
  }),
}));

export const userCategoryPreferencesRelations = relations(userCategoryPreferences, ({ one }) => ({
  user: one(users, {
    fields: [userCategoryPreferences.userId],
    references: [users.id],
  }),
  category: one(categories, {
    fields: [userCategoryPreferences.categoryId],
    references: [categories.id],
  }),
}));

export const financialPeriodsRelations = relations(financialPeriods, ({ one, many }) => ({
  user: one(users, {
    fields: [financialPeriods.userId],
    references: [users.id],
  }),
  transactions: many(transactions),
}));

// Tabela de refresh tokens
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(), // Token hasheado
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('refresh_tokens_user_id_idx').on(table.userId)]
);

// Tabela de transações recorrentes
export const recurringTransactions = pgTable(
  'recurring_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: TRANSACTION_TYPES }).notNull(),
    title: text('title').notNull(),
    amount: integer('amount').notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'no action' }),
    frequency: text('frequency', { enum: RECURRING_FREQUENCIES }).notNull(),
    // Null = conta padrão do usuário. Cartão: cada cobrança cai no período da fatura.
    accountId: uuid('account_id').references(() => accounts.id),
    dayOfMonth: integer('day_of_month'), // Para frequência monthly (1-31)
    dayOfWeek: integer('day_of_week'), // Para frequência weekly (0-6, domingo = 0)
    startDate: timestamp('start_date'),
    totalInstallments: integer('total_installments'),
    executedInstallments: integer('executed_installments').default(0).notNull(),
    nextExecution: timestamp('next_execution').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    description: text('description'),
    // Chave do título no extrato, para reconhecer o pagamento. Nulo: vale a chave do próprio título.
    statementKey: text('statement_key'),
    // Chave que o cliente gera por envio: o reenvio devolve a linha em vez de duplicar. Nulo sem chave.
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    unique('recurring_transactions_user_idempotency_key_unique').on(
      table.userId,
      table.idempotencyKey
    ),
    index('recurring_transactions_user_id_idx').on(table.userId),
    // O cron varre as ativas pela data da próxima execução.
    index('recurring_transactions_active_next_execution_idx').on(
      table.isActive,
      table.nextExecution
    ),
    check('recurring_transactions_amount_check', sql`${table.amount} > 0`),
    check('recurring_transactions_type_check', inList(table.type, TRANSACTION_TYPES)),
    check('recurring_transactions_frequency_check', inList(table.frequency, RECURRING_FREQUENCIES)),
    check(
      'recurring_transactions_day_of_month_check',
      sql`${table.dayOfMonth} is null or ${table.dayOfMonth} between 1 and 31`
    ),
    check(
      'recurring_transactions_day_of_week_check',
      sql`${table.dayOfWeek} is null or ${table.dayOfWeek} between 0 and 6`
    ),
  ]
);

// Relacionamentos para refresh tokens
export const refreshTokensRelations = relations(refreshTokens, ({ one }) => ({
  user: one(users, {
    fields: [refreshTokens.userId],
    references: [users.id],
  }),
}));

// Relacionamentos para transações recorrentes
export const recurringTransactionsRelations = relations(recurringTransactions, ({ one, many }) => ({
  user: one(users, {
    fields: [recurringTransactions.userId],
    references: [users.id],
  }),
  transactions: many(transactions),
  category: one(categories, {
    fields: [recurringTransactions.categoryId],
    references: [categories.id],
  }),
}));

// Tabela de empresas (F7 — horas extras)
export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    hourlyRate: integer('hourly_rate').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('companies_user_id_idx').on(table.userId)]
);

// Tabela de registros de horas extras (F7)
export const overtimeRecords = pgTable(
  'overtime_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    description: text('description'),
    startTime: timestamp('start_time').notNull(),
    endTime: timestamp('end_time').notNull(),
    hoursWorked: decimal('hours_worked', { precision: 10, scale: 2 }).notNull(),
    hourlyRateSnapshot: integer('hourly_rate_snapshot').notNull(),
    amount: integer('amount').notNull(),
    month: integer('month').notNull(),
    year: integer('year').notNull(),
    transactionId: uuid('transaction_id').references((): AnyPgColumn => transactions.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('overtime_records_user_id_idx').on(table.userId),
    index('overtime_records_company_id_idx').on(table.companyId),
    // A 0006 gravou 0/0 nos registros anteriores às colunas: valor legado que não pode quebrar update.
    check(
      'overtime_records_month_year_check',
      sql`(${table.month} = 0 and ${table.year} = 0) or (${table.month} between 1 and 12 and ${table.year} >= 2000)`
    ),
  ]
);

// Tabela de notificações (F2 — alertas de orçamento, extensível)
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: NOTIFICATION_TYPES }).notNull(),
    severity: text('severity', { enum: NOTIFICATION_SEVERITIES }).notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    relatedId: uuid('related_id'), // ex: budgetId (nullable p/ outros tipos futuros)
    periodId: uuid('period_id').references(() => financialPeriods.id, {
      onDelete: 'cascade',
    }),
    dedupeKey: text('dedupe_key').notNull().unique(), // idempotência
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_user_created_idx').on(table.userId, table.createdAt),
    index('notifications_user_unread_idx')
      .on(table.userId)
      .where(sql`not ${table.isRead}`),
    index('notifications_period_id_idx').on(table.periodId),
    check('notifications_type_check', inList(table.type, NOTIFICATION_TYPES)),
    check('notifications_severity_check', inList(table.severity, NOTIFICATION_SEVERITIES)),
  ]
);

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));

// Dispositivos registrados para push (FCM). Guardamos o Firebase Installation
// ID (FID) — o registration token está deprecado nos SDKs web e admin.
export const deviceRegistrations = pgTable(
  'device_registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Unique: o mesmo browser tem sempre o mesmo FID. Se outro usuário logar
    // nele, o upsert transfere o registro em vez de duplicar.
    fid: text('fid').notNull().unique(),
    userAgent: text('user_agent'),
    lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('device_registrations_user_id_idx').on(table.userId)]
);

export const deviceRegistrationsRelations = relations(deviceRegistrations, ({ one }) => ({
  user: one(users, {
    fields: [deviceRegistrations.userId],
    references: [users.id],
  }),
}));

export const companiesRelations = relations(companies, ({ one, many }) => ({
  user: one(users, {
    fields: [companies.userId],
    references: [users.id],
  }),
  overtimeRecords: many(overtimeRecords),
}));

export const overtimeRecordsRelations = relations(overtimeRecords, ({ one }) => ({
  user: one(users, {
    fields: [overtimeRecords.userId],
    references: [users.id],
  }),
  company: one(companies, {
    fields: [overtimeRecords.companyId],
    references: [companies.id],
  }),
}));
