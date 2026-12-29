/**
 * Schemas Zod de RESPONSE registrados como components.schemas (I1 parte-2).
 *
 * Fonte: shapes reais devolvidos pelos controllers/services/handlers.
 * Invariantes (ver moneyly/docs/specs/02-shared-domain.md):
 *  - dinheiro = INTEIRO em centavos (R$ 10,50 → 1050), persistido e calculado assim
 *  - datas = STRING (Date serializa p/ ISO no JSON; algumas já vêm formatadas dd/MM/yyyy)
 *  - valores derivados/calculados em runtime = number
 */
import { FORECAST_CONFIDENCES } from '@infra/db/schema.constants';
import { registry, z } from './registry';

const money = z.number().int().openapi({ example: 123450, description: 'Valor em centavos' });
const isoDate = z.string().openapi({ example: '2026-05-17T00:00:00.000Z' });

/* ───────── entidades base ───────── */

export const TransactionCategorySchema = registry.register(
  'TransactionCategory',
  z.object({ id: z.string().uuid(), name: z.string() })
);

export const TransactionSchema = registry.register(
  'Transaction',
  z.object({
    id: z.string().uuid(),
    type: z.enum(['income', 'expense']),
    title: z.string(),
    amount: money,
    description: z.string().nullable(),
    date: isoDate,
    periodId: z.string().uuid().nullable(),
    recurringTransactionId: z.string().uuid().nullable(),
    accountId: z.string().uuid(),
    createdAt: isoDate,
    updatedAt: isoDate,
    category: TransactionCategorySchema,
  })
);

export const TransactionListItemSchema = registry.register(
  'TransactionListItem',
  TransactionSchema.extend({
    displayTitle: z.string().openapi({
      description: 'Título sem o texto do banco; igual a title quando foi a pessoa que escreveu',
    }),
    paymentMethod: z.enum(['pix', 'debit', 'boleto', 'refund']).nullable(),
    installment: z.object({ number: z.number().int(), total: z.number().int() }).nullable(),
    billDueDate: isoDate.nullable(),
    tags: z.array(z.string()),
  })
);

export const CategorySchema = registry.register(
  'Category',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid().nullable(),
    name: z.string(),
    isGlobal: z.boolean(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const UserSchema = registry.register(
  'User',
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    email: z.string().email(),
    googleId: z.string().nullable().optional(),
    avatar: z.string().nullable().optional(),
    financialDayStart: z.number().int(),
    financialDayEnd: z.number().int(),
    firstAccess: z.boolean().nullable(),
    createdAt: isoDate,
  })
);

/* ───────── auth ───────── */

export const AuthSessionSchema = registry.register(
  'AuthSession',
  z.object({
    user: UserSchema,
    accessToken: z.string(),
    refreshToken: z.string(),
  })
);

export const AuthRefreshSchema = registry.register(
  'AuthRefresh',
  z.object({
    user: UserSchema,
    accessToken: z.string(),
  })
);

/* ───────── user settings ───────── */

export const FinancialPeriodUpdateSchema = registry.register(
  'FinancialPeriodUpdate',
  z.object({
    financialDayStart: z.number().int(),
    financialDayEnd: z.number().int(),
    firstAccess: z.boolean(),
  })
);

export const IncomeAndPeriodUpdateSchema = registry.register(
  'IncomeAndPeriodUpdate',
  z.object({
    financialDayStart: z.number().int(),
    financialDayEnd: z.number().int(),
    firstAccess: z.boolean(),
  })
);

export const GoalSchema = registry.register(
  'Goal',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    title: z.string(),
    description: z.string().nullable(),
    targetAmount: money,
    currentAmount: money.nullable(),
    targetDate: isoDate,
    startDate: isoDate,
    isActive: z.boolean().nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const BudgetSchema = registry.register(
  'Budget',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    categoryId: z.string().uuid(),
    monthlyLimit: money,
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const BudgetProgressSchema = registry.register(
  'BudgetProgress',
  z.object({
    id: z.string().uuid(),
    monthlyLimit: money.nullable(),
    category: TransactionCategorySchema,
    spent: z.number(),
    remaining: z.number(),
    percentage: z.number(),
    status: z.string().openapi({ description: 'safe | attention | warning | exceeded' }),
  })
);

export const RecurringTransactionSchema = registry.register(
  'RecurringTransaction',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    type: z.enum(['income', 'expense']),
    title: z.string(),
    amount: money,
    categoryId: z.string().uuid(),
    accountId: z.string().uuid().nullable(),
    frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
    dayOfMonth: z.number().int().nullable(),
    dayOfWeek: z.number().int().nullable(),
    startDate: isoDate.nullable(),
    totalInstallments: z.number().int().nullable(),
    executedInstallments: z.number().int(),
    nextExecution: isoDate,
    isActive: z.boolean(),
    description: z.string().nullable(),
    idempotencyKey: z.string().nullable(),
    statementKey: z.string().nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const RecurringTransactionListItemSchema = registry.register(
  'RecurringTransactionListItem',
  RecurringTransactionSchema.extend({
    lastPayment: z.object({ occurrenceDate: isoDate, date: isoDate, amount: money }).nullable(),
  })
);

export const FinancialPeriodSchema = registry.register(
  'FinancialPeriod',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    startDate: isoDate,
    endDate: isoDate,
    isActive: z.boolean().nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const FinancialPeriodSummarySchema = registry.register(
  'FinancialPeriodSummary',
  z.object({
    id: z.string().uuid(),
    startDate: isoDate,
    endDate: isoDate,
    label: z.string(),
    transactionCount: z.number().int(),
    isStored: z.boolean().optional(),
    isCurrent: z.boolean().nullable().optional(),
  })
);

// Data prevista exclusiva, como endDate: o último dia previsto exibido é o anterior.
const expectedEnd = isoDate.nullable().openapi({
  description: 'Data prevista de fim, exclusiva como endDate (último dia previsto = dia anterior)',
});

export const FinancialPeriodListItemSchema = registry.register(
  'FinancialPeriodListItem',
  FinancialPeriodSummarySchema.extend({
    isOpen: z.boolean(),
    expectedEnd,
    isOverdue: z.boolean().openapi({ description: 'Aberto com a data prevista já passada' }),
  })
);

export const FinancialPeriodStateSchema = registry.register(
  'FinancialPeriodState',
  z.object({
    id: z.string().uuid(),
    startDate: isoDate,
    endDate: isoDate,
    label: z.string(),
    isOpen: z.boolean(),
    expectedEnd,
    isOverdue: z.boolean(),
  })
);

export const FinancialPeriodCloseSchema = registry.register(
  'FinancialPeriodClose',
  z.object({ closed: FinancialPeriodStateSchema, open: FinancialPeriodStateSchema })
);

/* ───────── agregados / overview ───────── */

export const MonthlySummaryItemSchema = registry.register(
  'MonthlySummaryItem',
  z.object({
    month: z.string().openapi({ example: '2026-04' }),
    label: z.string().openapi({ example: 'Abril 2026' }),
    income: money,
    expense: money,
    balance: money,
  })
);

export const RecentTransactionItemSchema = registry.register(
  'RecentTransactionItem',
  z.object({
    id: z.string().uuid(),
    title: z.string(),
    type: z.enum(['income', 'expense']),
    amount: money,
    date: z.string().openapi({ example: '17/05/2026', description: 'dd/MM/yyyy' }),
    category: z.string(),
    description: z.string(),
  })
);

export const DashboardStatsSchema = registry.register(
  'DashboardStats',
  z.object({
    totalIncome: money,
    totalExpense: money,
    balance: money,
    percentUsed: z.number().nullable(),
    remainingBudget: money,
  })
);

const ChartCategoryItem = z.object({
  name: z.string(),
  income: money,
  expense: money,
});

export const DashboardOverviewSchema = registry.register(
  'DashboardOverview',
  z.object({
    stats: DashboardStatsSchema,
    selectedPeriod: z
      .object({
        id: z.string().uuid(),
        startDate: isoDate,
        endDate: isoDate,
        label: z.string(),
        transactionCount: z.number().int(),
        description: z.string(),
      })
      .nullable(),
    availablePeriods: z.array(FinancialPeriodSummarySchema),
    chart: z.object({
      data: z.array(ChartCategoryItem),
      categories: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
    recentTransactions: z.array(RecentTransactionItemSchema),
    transactionsCount: z.number().int(),
    previews: z.object({
      subscriptions: z.object({
        count: z.number().int(),
        topMonthlyCost: z.number().nullable(),
        topTitle: z.string().nullable(),
      }),
      comparison: z.object({
        signal: z.enum(['up', 'down', 'stable']),
        deltaPct: z.number().nullable(),
        topHighlight: z.string().nullable(),
      }),
    }),
  })
);

const signal = z.enum(['up', 'down', 'stable']);

// Tudo por período financeiro (periodId): compra no cartão conta no período do fechamento.
export const FinancialInsightsSchema = registry.register(
  'FinancialInsights',
  z.object({
    period: z.object({
      id: z.string().uuid(),
      startDate: isoDate,
      endDate: isoDate,
      label: z.string(),
      isOpen: z.boolean(),
    }),
    spending: z.object({
      income: z.number(),
      expense: z.number(),
      // Contas recorrentes que ainda vão cair no período (0 se encerrado).
      upcomingExpense: z.number(),
      projectedExpense: z.number(),
      // Média dos até 5 períodos anteriores com `comparable`; null sem nenhum.
      averageExpense: z.number().nullable(),
      deltaPct: z.number().nullable(),
      signal,
      periodsCompared: z.number().int(),
      // Cada conta cortada no próprio extrato, contra os mesmos dias do período anterior.
      // `through` é o corte mais recente; null sem o que comparar ou com o anterior não `comparable`.
      samePoint: z
        .object({
          through: isoDate,
          incomeDeltaPct: z.number().nullable(),
          expenseDeltaPct: z.number().nullable(),
        })
        .nullable(),
    }),
    history: z.array(
      z.object({
        periodId: z.string().uuid(),
        label: z.string(),
        startDate: isoDate,
        endDate: isoDate,
        income: z.number(),
        expense: z.number(),
        projectedExpense: z.number(),
        isSelected: z.boolean(),
        comparable: z
          .boolean()
          .openapi({ description: 'Vale para a média: fechado, inteiro e com extrato em dia' }),
        dataThrough: isoDate
          .nullable()
          .openapi({ description: 'Corte do extrato quando está atrasado' }),
        isOpen: z.boolean(),
        // Da maior para a menor. `categoryId` não é uuid: "Não detalhado" usa `card-unposted`.
        categories: z.array(
          z.object({
            categoryId: z.string(),
            name: z.string(),
            // Inclui `unposted`; `count` conta só saída lançada.
            amount: z.number(),
            unposted: z.number(),
            count: z.number().int(),
          })
        ),
      })
    ),
    categories: z.array(
      z.object({
        categoryId: z.string().uuid(),
        name: z.string(),
        amount: z.number(),
        share: z.number(),
        averageAmount: z.number().nullable(),
        deltaPct: z.number().nullable(),
        signal,
      })
    ),
    // Têm média e não têm gasto no período. `categoryId` pode ser `card-unposted`.
    zeroedCategories: z.array(
      z.object({
        categoryId: z.string(),
        name: z.string(),
        averageAmount: z.number(),
      })
    ),
  })
);

export const SubscriptionCandidateSchema = registry.register(
  'SubscriptionCandidate',
  z.object({
    title: z.string(),
    categoryId: z.string().uuid(),
    categoryName: z.string(),
    averageAmount: money,
    occurrences: z.number().int(),
    cadence: z.enum(['weekly', 'monthly', 'yearly']),
    firstDate: isoDate,
    lastDate: isoDate,
    nextEstimatedDate: isoDate,
    monthlyCost: z.number(),
  })
);

export const RecurringSuggestionSchema = registry.register(
  'RecurringSuggestion',
  z.object({
    key: z.string(),
    type: z.enum(['income', 'expense']),
    title: z.string(),
    amount: money,
    minAmount: money,
    maxAmount: money,
    categoryId: z.string().uuid(),
    accountId: z.string().uuid(),
    frequency: z.enum(['weekly', 'monthly', 'yearly']),
    dayOfMonth: z.number().int().nullable(),
    dayOfWeek: z.number().int().nullable(),
    occurrences: z.number().int(),
    lastDate: isoDate,
    isMissing: z.boolean(),
    isSuggested: z.boolean(),
  })
);

export const TransactionImportPreviewSchema = registry.register(
  'TransactionImportPreview',
  z.object({
    // Conta resolvida (informada ou pela chave do arquivo); null quando o usuário precisa escolher.
    accountId: z.string().uuid().nullable(),
    needsAccount: z.boolean(),
    accountKey: z.string(),
    // Tipo de conta que o arquivo aceita; null quando vale qualquer uma (OFX).
    requiredAccountType: z.enum(['checking', 'credit_card']).nullable(),
    // Primeiro dia coberto pelo arquivo; null em fatura. Volta na confirmação.
    from: isoDate.nullable(),
    // Último dia coberto pelo arquivo; volta na confirmação.
    through: isoDate,
    // Só na fatura em PDF: vencimento e total impressos nela.
    bill: z.object({ dueDate: isoDate, total: z.number().nullable() }).nullable(),
    // Linhas que o arquivo trazia e a prévia deixou de fora por não serem importáveis.
    discardedRows: z.number().int(),
    items: z.array(
      z.object({
        externalId: z.string(),
        type: z.enum(['income', 'expense']),
        amount: z.number(),
        date: isoDate,
        title: z.string(),
        status: z.enum([
          'new',
          'imported',
          'possible_duplicate',
          'bill_payment',
          'transfer',
          'savings',
        ]),
        // Id do lançamento ou da transferência digitada no app que a linha confirma.
        duplicateOf: z.string().uuid().nullable(),
        // Outra ponta já lançada noutra conta corrente: confirmar com transferOf vira transferência.
        transferOf: z
          .object({ transactionId: z.string().uuid(), accountId: z.string().uuid() })
          .nullable(),
        // Caixinha que recebe ou devolve o valor: confirmar com savingsAccountId vira transferência.
        savingsAccountId: z.string().uuid().nullable(),
        suggestedCategoryId: z.string().uuid().nullable(),
        suggestionSource: z.enum(['history', 'rule', 'fallback']),
        // Entrada perto de uma ocorrência do salário: confirmar com recurringTransactionId faz ela
        // contar no período indicado. Null fora de conta corrente e em linha que não é entrada nova.
        salaryOf: z
          .object({
            recurringTransactionId: z.string().uuid(),
            occurrenceDate: isoDate,
            periodStart: isoDate,
            periodEnd: isoDate,
          })
          .nullable(),
        // A entrada que o app toma como salário; as demais com salaryOf podem ser marcadas à mão.
        salarySuggested: z.boolean(),
      })
    ),
  })
);

export const TransactionImportResultSchema = registry.register(
  'TransactionImportResult',
  z.object({
    created: z.number().int(),
    skipped: z.number().int(),
    billsPaid: z.number().int(),
    transfers: z.number().int(),
    // Linhas que confirmaram um lançamento que já estava no app.
    linked: z.number().int(),
  })
);

export const NotificationSchema = registry.register(
  'Notification',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    type: z.enum([
      'budget_alert',
      'bill_reminder',
      'goal_milestone',
      'spending_alert',
      'transaction_income',
      'transaction_expense',
      'check_in_reminder',
    ]),
    severity: z.enum(['info', 'warning', 'danger']),
    title: z.string(),
    message: z.string(),
    relatedId: z.string().uuid().nullable(),
    periodId: z.string().uuid().nullable(),
    dedupeKey: z.string(),
    isRead: z.boolean(),
    createdAt: isoDate,
  })
);

export const TransactionSummarySchema = registry.register(
  'TransactionSummary',
  z.object({
    totalIncome: z.number(),
    totalExpenses: z.number(),
    balance: z.number(),
    percentUsed: z.number().nullable(),
    byCategory: z.record(z.string(), z.number()),
    alert: z.string().nullable(),
  })
);

export const CurrentPeriodSummarySchema = registry.register(
  'CurrentPeriodSummary',
  z.object({
    currentPeriod: z.object({
      startDate: isoDate,
      endDate: isoDate,
      description: z.string(),
    }),
    totalIncome: z.number(),
    totalExpenses: z.number(),
    balance: z.number(),
    percentUsed: z.number().nullable(),
    byCategory: z.record(z.string(), z.number()),
    alert: z.string().nullable(),
    transactionsCount: z.number().int(),
  })
);

export const TransferSchema = registry.register(
  'Transfer',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    fromAccountId: z.string().uuid(),
    toAccountId: z.string().uuid(),
    amount: money,
    date: isoDate,
    description: z.string().nullable(),
    fromExternalId: z.string().nullable(),
    toExternalId: z.string().nullable(),
    idempotencyKey: z.string().nullable(),
    createdAt: isoDate,
  })
);

export const CardBillPaymentSchema = registry.register(
  'CardBillPayment',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    accountId: z.string().uuid(),
    dueDate: isoDate,
    source: z.enum(['manual', 'import']),
    paidAt: isoDate,
    createdAt: isoDate,
  })
);

export const CardOpenBillSchema = registry.register(
  'CardOpenBill',
  z.object({ dueDate: isoDate, amount: money, informedAt: isoDate })
);

const cardBillCategory = z.object({
  categoryId: z.string().uuid(),
  name: z.string(),
  amount: z.number(),
});

export const CardBillsSchema = registry.register(
  'CardBills',
  z.object({
    periodId: z.string().uuid(),
    // open: a fatura que falta pagar em cada cartão (período atual). period: as que fecham nele.
    mode: z.enum(['open', 'period']),
    total: z.number(),
    bills: z.array(
      z.object({
        accountId: z.string().uuid(),
        name: z.string(),
        closingDay: z.number().int(),
        dueDay: z.number().int(),
        // Vencimento da fatura mostrada; em open pode cair fora do período (null se o período
        // não tiver o dia).
        dueDate: isoDate.nullable(),
        // Fechamento da fatura mostrada; null sem vencimento.
        closingDate: isoDate.nullable(),
        payment: z.object({ paidAt: isoDate, source: z.enum(['manual', 'import']) }).nullable(),
        // Fatura anterior à mostrada, quando paga; sempre null em period.
        lastPaid: z
          .object({
            dueDate: isoDate,
            total: money,
            payment: z.object({ paidAt: isoDate, source: z.enum(['manual', 'import']) }),
          })
          .nullable(),
        // Faturas a vencer e não pagas; null sem limite cadastrado.
        limit: z.object({ total: z.number(), used: z.number(), available: z.number() }).nullable(),
        total: z.number(),
        // Parcelas previstas, já dentro de total e das categorias.
        projected: money,
        // Valor informado para este vencimento; total é o maior entre ele e as categorias.
        informed: z.object({ amount: money, informedAt: isoDate }).nullable(),
        categories: z.array(cardBillCategory),
      })
    ),
  })
);

const cardBillPayment = z.object({ paidAt: isoDate, source: z.enum(['manual', 'import']) });

export const CardBillHistorySchema = registry.register(
  'CardBillHistory',
  z.object({
    accountId: z.string().uuid(),
    // Uma fatura por mês, da mais antiga com lançamento ou valor informado até a última com parcela
    // prevista, valor informado ou a primeira sem pagamento.
    bills: z.array(
      z.object({
        dueDate: isoDate,
        // Pelo fechamento do cartão: closed já fechou (paga ou não), open ainda recebe compras,
        // projected vem depois da aberta: parcelas previstas e, se houver, o valor informado.
        status: z.enum(['closed', 'open', 'projected']),
        total: money,
        // Parcelas lançadas mais as previstas; other é o resto do total.
        installments: money,
        other: money,
        // Valor informado para este vencimento; total é o maior entre ele e o que se conhece.
        informed: money.nullable(),
        payment: cardBillPayment.nullable(),
        // Parcelas previstas, já dentro de total e das categorias.
        projected: money,
        // Compras menos estornos mais as previstas; com informado maior, somam menos que total.
        categories: z.array(cardBillCategory),
      })
    ),
    installmentItems: z.array(
      z.object({
        title: z.string(),
        amount: money,
        count: z.number().int(),
        // Parcelas em fatura sem pagamento, da primeira que GET /overview/card-bills pode mostrar em
        // diante, mesmo além da última coluna. A já vencida só conta enquanto o extrato da conta
        // corrente não a alcança.
        remaining: money,
        installments: z.array(
          // amount é o desta parcela: a série tolera alguns centavos de diferença entre elas.
          z.object({
            number: z.number().int(),
            dueDate: isoDate,
            projected: z.boolean(),
            amount: money,
          })
        ),
      })
    ),
  })
);

export const InsightPlacesSchema = registry.register(
  'InsightPlaces',
  // Da maior soma para a menor. `amount` já vem sem os estornos de cartão; `count` conta só saídas.
  z.array(z.object({ name: z.string(), amount: money, count: z.number().int() }))
);

const moneyFlowCategory = z.object({
  accountId: z.string().uuid(),
  categoryId: z.string().uuid(),
  name: z.string(),
  amount: money,
  count: z.number().int(),
});

export const MoneyFlowSchema = registry.register(
  'MoneyFlow',
  z.object({
    periodId: z.string().uuid(),
    // Só correntes e caixinhas com movimento no período, inclusive removidas.
    accounts: z.array(
      z.object({
        accountId: z.string().uuid(),
        name: z.string(),
        type: z.enum(['checking', 'savings']),
        isActive: z.boolean(),
      })
    ),
    // Transações das contas que não são cartão, pelo período gravado nelas.
    income: z.array(moneyFlowCategory),
    expenses: z.array(moneyFlowCategory),
    // Pela data no período, uma linha por sentido.
    transfers: z.array(
      z.object({
        fromAccountId: z.string().uuid(),
        toAccountId: z.string().uuid(),
        amount: money,
        count: z.number().int(),
      })
    ),
    // Faturas pagas por extrato importado. Cartão null = não identificado.
    billPayments: z.array(
      z.object({
        accountId: z.string().uuid(),
        date: isoDate,
        amount: money,
        cardId: z.string().uuid().nullable(),
        cardName: z.string().nullable(),
        dueDate: isoDate.nullable(),
      })
    ),
  })
);

export const ForecastResponseSchema = registry.register(
  'ForecastResponse',
  z.object({
    freeBalance: z.object({
      total: money,
      // Data do próximo salário; sem salário, fim do período financeiro atual.
      until: isoDate,
      confidence: z.enum(FORECAST_CONFIDENCES),
      components: z.object({
        accountsBalance: money,
        otherIncome: money,
        recurringExpense: money,
        cardBills: money,
      }),
      nextPayment: z
        .object({
          date: isoDate,
          salary: money,
          overtime: money,
          total: money,
        })
        .nullable(),
      committedAfter: money,
      // Soma dos informados que superaram as compras e entraram em cardBills; null se nenhum.
      informedBills: z.object({ amount: money, informedAt: isoDate }).nullable(),
      // Itens já somados em total, faturas por cartão e vencimento; o próximo salário não entra.
      events: z.array(
        z.object({
          date: isoDate,
          kind: z.enum(['income', 'recurring_expense', 'card_bill']),
          name: z.string(),
          amount: money,
          accountId: z.string().uuid().nullable(),
        })
      ),
      // Valor guardado no mesmo dia do período anterior (ou até 3 dias antes); null sem registro.
      previous: z
        .object({
          date: isoDate,
          total: money,
          confidence: z.enum(FORECAST_CONFIDENCES),
        })
        .nullable(),
    }),
  })
);

export const TransactionListSummarySchema = registry.register(
  'TransactionListSummary',
  z.object({
    totalExpense: z.number(),
    totalIncome: z.number(),
    percentUsed: z.number().nullable(),
    alert: z.string().nullable(),
    // Parte das faturas que fecham no período ainda sem compra lançada; já está em totalExpense.
    cardUnposted: z.number(),
  })
);

export const AccountSchema = registry.register(
  'Account',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    name: z.string(),
    type: z.enum(['checking', 'credit_card', 'savings']),
    closingDay: z.number().int().nullable(),
    dueDay: z.number().int().nullable(),
    creditLimit: money.nullable(),
    openingBalance: money,
    // Só em GET /accounts: saldo inicial + movimentos depois da data dele; null sem saldo inicial.
    currentBalance: money.nullable().optional(),
    openingBalanceDate: isoDate.nullable(),
    dataThrough: isoDate.nullable(),
    // Período do último arquivo importado; dueDate só quando ele foi fatura em PDF.
    lastImportFrom: isoDate.nullable(),
    lastImportThrough: isoDate.nullable(),
    lastImportDueDate: isoDate.nullable(),
    statementKey: z.string().nullable(),
    // Só caixinha: quanto do CDI rende (100 = 100% do CDI); null = sem estimativa.
    cdiPercent: z.number().int().nullable(),
    // Só em GET /accounts e só caixinha com cdiPercent e saldo inicial: rendimento bruto estimado
    // desde a data do saldo inicial, e o último dia de CDI usado. null nos demais casos.
    estimatedYield: money.nullable().optional(),
    yieldThrough: isoDate.nullable().optional(),
    // Só em GET /accounts: fresh até 7 dias após dataThrough; empty = nunca importou.
    freshness: z.enum(['fresh', 'stale', 'empty']).optional(),
    // Só em GET /accounts: fatura aberta hoje; null quando não é cartão.
    openBill: z
      .object({ dueDate: isoDate, amount: money.nullable(), informedAt: isoDate.nullable() })
      .nullable()
      .optional(),
    isDefault: z.boolean(),
    isActive: z.boolean(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const CompanySchema = registry.register(
  'Company',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    name: z.string(),
    hourlyRate: money,
    isActive: z.boolean(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
);

export const OvertimeRecordSchema = registry.register(
  'OvertimeRecord',
  z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    companyId: z.string().uuid(),
    description: z.string().nullable(),
    startTime: isoDate,
    endTime: isoDate,
    hoursWorked: z.string().openapi({ example: '8.5', description: 'Horas (decimal)' }),
    hourlyRateSnapshot: money,
    amount: money,
    month: z.number().int(),
    year: z.number().int(),
    transactionId: z.string().uuid().nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
    company: z.object({ id: z.string().uuid(), name: z.string() }),
  })
);

export const OvertimeSummarySchema = registry.register(
  'OvertimeSummary',
  z.object({
    month: z.number().int(),
    year: z.number().int(),
    totalHours: z.number(),
    totalAmount: money,
    byCompany: z.array(
      z.object({
        companyId: z.string().uuid(),
        companyName: z.string(),
        hours: z.number(),
        amount: z.number(),
      })
    ),
  })
);
