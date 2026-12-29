# 03 — Modelo de Domínio

Fonte de verdade: `src/infra/db/schema.ts` (Drizzle). Atualizar este doc quando o schema mudar.

> **Âncora:** sincronizado em commit `687b470` (refactor overtime month/year). Se HEAD divergiu e mexeu em `src/infra/db/schema.ts`, releia o schema antes de confiar.

## Tabelas

### `users`

`id` uuid PK · `name` · `email` unique · `password` (nullable, OAuth) · `googleId` unique nullable · `avatar` · `financialDayStart` int default 1 · `financialDayEnd` int default 31 · `firstAccess` bool default true · timestamps.

> `financialDayStart/End` definem o período financeiro pessoal (não o mês civil).

### `transactions`

`id` · `userId`→users (cascade) · `type` enum `income|expense` · `title` · `amount` int centavos · `categoryId`→categories (cascade) · `periodId`→financial_periods (cascade, nullable) · `recurringTransactionId` uuid nullable · `overtimeRecordId` uuid nullable (FK→overtime_records; transação derivada de horas extras) · `accountId`→accounts · `billDueDate` timestamp nullable (vencimento da fatura em que a compra de cartão cai; fecha a fatura por vencimento) · `externalId` (único por usuário, chave da importação) · `tags` text[] default `{}` (até 5, 20 caracteres, minúsculas) · `titleEdited` bool default false (título escrito pela pessoa num lançamento importado: não é trocado pelo nome limpo) · `description` · `date` default now · timestamps.

> `recurringTransactionId` é preenchido pelo salário confirmado no check-in ou em `PUT /transactions/:id`, pela importação, que liga a saída nova à recorrência mensal que ela paga, e pelo cadastro em lote das sugestões (`features/09-subscription-to-recurring.md`). Regra da ligação: `05-feature-catalog.md`, seção "Recurring Transactions".

### `categories`

`id` · `userId`→users nullable (null = global) · `name` · `isGlobal` bool default false · timestamps.

> Categorias globais (seed) + customizadas por usuário. Visibilidade por usuário em `user_category_preferences`.

### `user_category_preferences`

`id` · `userId`→users · `categoryId`→categories · `isVisible` bool default true · timestamps.

> Controla quais categorias globais o usuário vê/oculta.

### `budgets` (orçamento por categoria)

`id` · `userId`→users · `categoryId`→categories · `monthlyLimit` int centavos · timestamps.

> **Regra:** 1 orçamento por categoria por usuário (service checa `findByUserIdAndCategoryId` → 409 "Já existe um orçamento para esta categoria").
> Progresso (`spent`/`remaining`/`percentage`/`status`) é calculado em runtime sobre transações do período. `status`: `safe` <75 · `attention` ≥75 · `warning` ≥90 · `exceeded` ≥100.

### `goals` (metas de poupança)

`id` · `userId`→users · `title` · `description` · `targetAmount` int centavos · `currentAmount` int centavos default 0 · `targetDate` · `startDate` default now · `isActive` bool default true · timestamps.

### `goal_milestones`

`id` · `goalId`→goals (cascade) · `percentage` int (25/50/75/100) · `amount` int centavos · `isReached` bool · `reachedAt` · createdAt.

### `financial_periods`

`id` · `userId`→users · `startDate` · `endDate` · `isActive` bool default true · timestamps.

> Materialização do período financeiro. Criado/garantido pelo middleware `ensurePeriodExists` (atual + 1 futuro). Transações referenciam via `periodId`.

### `notifications` (F2/F8/F9 + transações)

`id` · `userId`→users (cascade) · `type` enum `budget_alert|bill_reminder|goal_milestone|spending_alert|transaction_income|transaction_expense|check_in_reminder` · `severity` enum `info|warning|danger` · `title` · `message` · `relatedId` uuid nullable (budgetId/recurringId/goalId/transactionId) · `periodId`→financial_periods (cascade, nullable) · `dedupeKey` text **unique** · `isRead` bool default false · `createdAt`.

> **Idempotência por `dedupeKey`:** `budget:<budgetId>:<periodId>:<status>` (F2) · `bill:<recurringId>:<yyyy-MM-dd>` (F8) · `goal:<goalId>:milestone:<pct>` (F9) · `spending:<userId>:<periodId>:<status>` · `transaction:<transactionId>` (criação de lançamento). Coluna `type` é text sem CHECK no Postgres — enum só em TS, extensão não exige migration. Push data-only inclui `url`/`icon`/`badge`/`relatedId` (ver `helpers/push-visual.ts`).

### `companies` (F7 — horas extras)

`id` · `userId`→users (cascade) · `name` varchar(100) · `hourlyRate` int centavos · `isActive` bool default true · timestamps.

> Soft-delete via `isActive = false` — preserva histórico de overtime vinculado. Mudança de `hourlyRate` não recalcula registros existentes (taxa congelada em `overtime_records.hourlyRateSnapshot`).

### `overtime_records` (F7 — horas extras)

`id` · `userId`→users (cascade) · `companyId`→companies (cascade) · `description` varchar(500) nullable · `startTime` timestamp · `endTime` timestamp · `hoursWorked` decimal(10,2) (calculado e armazenado) · `hourlyRateSnapshot` int centavos (congelado no cadastro) · `amount` int centavos (`round(hoursWorked x hourlyRateSnapshot)`, armazenado) · `month` int (1-12) · `year` int — mês civil derivado de `startTime` · `transactionId` uuid nullable→transactions (legado) · timestamps.

> Usa **mês civil** (não período financeiro) para agrupar/filtrar. Desde o F21 horas extras não criam, sincronizam nem removem transação; `transactionId` fica nulo e sai em migration separada. Horas do mês M entram no salário do começo do mês M+1.

### `refresh_tokens`

`id` · `userId`→users · `token` unique (hasheado) · `expiresAt` · createdAt.

### `recurring_transactions`

`id` · `userId`→users · `type` `income|expense` · `title` · `amount` · `categoryId`→categories · `accountId`→accounts nullable (nulo: conta padrão) · `frequency` enum `daily|weekly|monthly|yearly` · `dayOfMonth` int (monthly) · `dayOfWeek` int 0-6 (weekly, dom=0) · `startDate` · `totalInstallments` · `executedInstallments` int default 0 · `nextExecution` (notNull) · `isActive` bool default true · `description` · `statement_key` text nullable · timestamps.

> `statement_key` (migration `0038`) é a chave do nome no extrato de onde a recorrência nasceu. Na digitada à mão é nulo, e vale a chave do próprio título. A chave é o nome do lugar em minúsculas, sem acento, sem palavras com número e só com letras (`transaction/helpers/title-key.ts`).

> Desde o F21 recorrência é só previsão. O scheduler diário (`processRecurringTransactions`) atualiza `nextExecution`/`executedInstallments` e desativa ao atingir `totalInstallments`, sem criar `transactions`.

### `accounts` (colunas do F21)

`data_through` timestamp nullable: última data coberta por arquivo importado. `statement_key` text nullable, único por usuário (índice parcial): identifica a origem do arquivo. Migration `0018`, escrita à mão como as 0006 a 0017.

### `accounts` (colunas do F22)

`last_import_from`, `last_import_through` e `last_import_due_date`, timestamps nullable: período do último arquivo confirmado e, quando ele foi fatura em PDF, o vencimento. Só para exibição no check-in. Ao contrário de `data_through`, recuam quando o arquivo é mais antigo. Migration `0020`, escrita à mão.

### `bill_payment_outflows` (F21)

`id` · `userId`→users (cascade) · `accountId`→accounts · `amount` int centavos · `date` · `externalId` text · `createdAt`. Único em `(userId, externalId)`. Linha `bill_payment` de extrato de conta corrente: reduz `currentBalance`, não é transação nem transferência, e não entra em realizado, estatísticas ou insights. Apagada por `db:reset-user`.

### `transfers`

`id` · `userId`→users (cascade) · `fromAccountId`/`toAccountId`→accounts · `amount` int centavos · `date` · `description` · `fromExternalId`/`toExternalId` (únicos por usuário, casam a transferência importada com as duas pontas do extrato) · `createdAt`. Índice `(userId, date)`. Só entre contas correntes e caixinhas: cartão não entra. Gera uma saída na origem e uma entrada no destino (`helpers/transfer-legs.ts`) no saldo de cada conta, nunca em receita ou despesa.

### `card_bill_payments`

`id` · `userId`→users (cascade) · `accountId`→accounts · `dueDate` · `source` (`manual` | `import`) · `paidAt` · `createdAt`. Único em `(accountId, dueDate)`. Fatura paga: ausência de linha significa pendente.

### `card_open_bills`

`id` · `userId`→users (cascade) · `accountId`→accounts · `dueDate` · `amount` int centavos (`>= 0`) · `carriedAmount` int centavos (`>= 0`, padrão 0) · `informedAt` · `createdAt`. Único em `(accountId, dueDate)`. Quanto o usuário disse faltar pagar da fatura aberta; o saldo livre usa o informado no lugar do estimado. A fatura em PDF com saldo da anterior também grava aqui: `amount` é o total do arquivo e `carriedAmount` a parte que veio da anterior, que é devida nesta fatura mas fica fora do gasto (já contou naquela). Migration `0037`.

### `free_balance_snapshots` (Saldo Livre diário)

`id` · `userId`→users (cascade) · `day` timestamp (meia-noite de São Paulo) · `total` int centavos (pode ser negativo) · `confidence` `low|medium|high` (CHECK no banco) · `createdAt` · `updatedAt`. Único em `(userId, day)`. Gravada pelo job `free balance snapshots`, o último do cron diário (depois das recorrências e da reconciliação de períodos), para quem já passou do primeiro acesso; rodar de novo no mesmo dia atualiza a linha, e a falha em um usuário não impede os demais. `GET /overview/forecast` lê daqui o `freeBalance.previous`. Não há como preencher dias passados. Some junto com o usuário (cascade) e é apagada por `db:reset-user`. Migration `0035`.

### `cdi_rates`

`date` (PK) · `rate` decimal(12,8), % ao dia da série 12 do SGS · `createdAt`. Global, não pertence a usuário. Só tem dia útil.

### `device_registrations`

`id` · `userId`→users (cascade) · `fid` text único · `userAgent` · `lastSeenAt` · `createdAt`. O FID é único: o mesmo navegador que troca de usuário transfere o registro em vez de duplicar. No máximo `MAX_DEVICES_PER_USER` por usuário: ao passar do teto, o registro com `lastSeenAt` mais antigo sai.

### `financial_periods` (colunas do período armazenado)

`expected_end` e `previous_expected_end` (timestamp nullable): data prevista de fim, só do período aberto, e a anterior, que serve para desfazer o fechamento. `end_date` é **exclusivo**: o período que termina no dia 9 grava `end_date` no dia 10 à meia-noite de São Paulo, e o seguinte começa nessa mesma data. Único em `(user_id, start_date, end_date)`.

## Relacionamentos chave

- `users` 1—N `transactions`, `categories`, `budgets`, `goals`, `financialPeriods`, `refreshTokens`, `recurringTransactions`, `categoryPreferences`, `companies`, `overtimeRecords`, `freeBalanceSnapshots`.
- `transactions` N—1 `users`, `categories`, `financialPeriods`; FK nullable → `recurringTransactions`, `overtimeRecords`.
- `goals` 1—N `goalMilestones`.
- `companies` 1—N `overtimeRecords`.
- Deletes em cascata via FK `onDelete: "cascade"`.

## Tipos inferidos

`schema.ts` exporta `Entidade`/`NewEntidade` para cada tabela (`$inferSelect`/`$inferInsert`). Repositórios usam esses tipos. Tipos de resposta de domínio (ex: `BudgetProgress`) em `src/types/*.types.ts`.

## Regras de negócio não óbvias

- Dinheiro é inteiro em centavos (R$ 10,50 → `1050`), em toda coluna monetária e em toda resposta. O teto aceito é `MAX_AMOUNT_CENTS` (`core/helpers/amount.constants.ts`), o mesmo do front.
- `numeric` do Postgres (`overtime_records.hours_worked`, `cdi_rates.rate`) sai como string, exatamente como o banco devolve (`"8.50"`); o `ResponseHandler` não reescreve texto. Quem consome converte com `Number()`.
- Período financeiro ≠ mês civil — sempre calcular via helpers de `financial-period.ts` no timezone São Paulo.
- `getUserBudgetsService` aceita `periodId?` opcional (query) — sem ele usa período atual (`ensureCurrentPeriodExists`).
- Categoria global tem `userId = null` + `isGlobal = true`; não deletável por usuário comum.
- Overtime usa mês civil (`month`/`year`) para agrupamento — independente do período financeiro do usuário.
