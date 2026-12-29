# 05 — Catálogo de Features

Mapa de módulos → arquivos + regras não-óbvias. Atualizar ao adicionar/alterar feature.
Cada módulo segue camadas: `routes/<x>.router.ts` → `controllers/<x>.controller.ts` → `services/<x>.service.ts` → `repositories/<x>.repository.ts`.

> **Âncora:** sincronizado em commit `239f099`.
> **Fonte de verdade de endpoints/payloads: `openapi.json`** (Swagger `/api-docs`). Lista abaixo é orientação rápida — em divergência, vale o openapi. Specs aqui focam o que o openapi NÃO diz (regras, scheduler, internals).

## Auth (`/auth`)

- `POST /auth/sign-up` cadastro · `POST /auth/sign-in` login · `POST /auth/google` OAuth Google · refresh token.
- Criação de conta (`sign-up` e e-mail novo no Google) responde 403 enquanto `SIGN_UP_ENABLED` não for `true`. Regra em `validations/sign-up.validation`.
- Arquivos: `auth.controller`, `auth.service` (login/signup), `google.service` (OAuth), `refresh-token.repository`, `user.repository`, helpers `token.ts`/`bcrypt.ts`. Schema `auth.schema.ts`.

## User (`/user`)

- Perfil, `financialDayStart/End`, `firstAccess`. Sem renda fixa: a renda do período é entradas realizadas + recorrentes previstas (`period-projection/helpers/expected-income.ts`); salário entra como recorrência de entrada.
- `user.controller`/`user.service`/`user.repository`. Schema `user.schema.ts`. `requireUser` em `validations/user.validation.ts`.

## Transactions (`/transactions`)

- `POST /transactions/create` criar · `GET /transactions/` listar (paginado) · `PUT /transactions/:id` · `DELETE /transactions/:id` · `GET /transactions/summary` resumo · `GET /transactions/summary-current-period` resumo período atual.
- `GET /transactions/` aceita query params: `category` (uuid), `periodId` (uuid), `type` (`income|expense`), `startDate`, `endDate`, `page`, `limit`. Quando `periodId` é passado, filtra diretamente pela coluna — mais preciso que range de data.
- Cada item de `GET /transactions/` traz também `displayTitle` (nome limpo por `helpers/place-name.ts`; lançamento manual, ligado na importação ou com título editado devolve o próprio `title`), `paymentMethod` (`pix|debit|boleto|refund|null`), `installment` (`{ number, total } | null`), `billDueDate` e `tags`. Monta em `helpers/transaction-list-item.ts`. `POST` e `PUT` aceitam `tags`: no `PUT`, ausente não muda e `[]` limpa.
- `GET /transactions/export` CSV aceita os mesmos filtros (sem paginação): `periodId`, `type`, `startDate`, `endDate`.
- `/accounts` (F12) CRUD de contas e cartões (`checking` | `credit_card` com `closingDay`/`dueDay`); conta padrão criada sob demanda. Toda transação tem `accountId`; no cartão o `periodId` é o do vencimento da fatura (`account/helpers/billing-date.ts`). Filtro `accountId` em `GET /transactions/` e export.
- `POST /transactions/import/preview` (F11) recebe OFX em base64url (`file`; UTF-8 ou windows-1252), devolve itens `new`/`imported`/`possible_duplicate` (manual com mesmo tipo, valor e dia SP) + categoria sugerida (`helpers/import-category-suggester.ts`), nesta ordem: mesma descrição no histórico, regra por palavra-chave, descrição parecida no histórico (mais da metade das palavras iguais) e "Outros". Saída só aprende com saída; entrada olha as entradas e depois as saídas, por causa do estorno. No Pix do Nubank o banco de quem recebe não conta. `POST /transactions/import` cria os confirmados; idempotente por `transactions.external_id` (`banco:conta:FITID`, único por usuário). Sem push por linha. Parser puro: `helpers/ofx-parser.ts`. Fatura do Inter em PDF (`%PDF-`): texto via `pdf-parse` (`helpers/pdf-text.ts`), parser puro `helpers/inter-bill-parser.ts` (linha começa com "01 de set. 2026", termina no valor; `+` = crédito; Pix parcelado em 3 linhas). Preview devolve `bill { dueDate, total }`; confirm com `billDueDate` põe todas as linhas do cartão no período do vencimento (parcela de compra antiga também). Id estável: `inter-pdf:dia:valor:título:ordem`. Statuses também `bill_payment` e `transfer` (ver F12). `isBillPayment` recebe o tipo da conta: entrada em corrente e despesa em cartão nunca são pagamento de fatura. `billPayments` da confirmação leva `externalId`; em conta corrente cada linha grava uma saída em `bill_payment_outflows`, e reenvio não duplica (a prévia marca a linha como `imported`). O mesmo extrato em outro formato (OFX e PDF) traz outro `externalId`: a prévia reconhece a linha pelo tipo, valor e data (até 3 dias) contra o que veio do outro formato em `transactions`, `bill_payment_outflows` e `transfers`. Transferência digitada no app volta como `possible_duplicate`, com o id dela em `duplicateOf`; confirmar grava o id da linha na ponta desta conta (`from_external_id` ou `to_external_id`), sem criar nada.
- **Import no check-in (F21):** `accountId` é opcional na prévia, para qualquer formato. O parser devolve `accountKey` (OFX: `banco:conta`; PDF do Inter: `inter:<identificador do cartão>`) e `through` (DTEND ou a maior data de lançamento). Com `accountKey` conhecida em `accounts.statement_key`, o back resolve a conta; com chave nova, a resposta traz `needsAccount: true` e a associação é salva na confirmação. Chaves fracas (`:pdf`, `:unknown`) nunca são salvas (`helpers/statement-key.ts`). `POST /transactions/import` exige `accountId`, `accountKey` e `through`, aceita `items: []` e atualiza `data_through` com o maior valor entre o atual e `through`, limitado a hoje. OFX sem lançamentos mas com `DTEND` é aceito. `GET /accounts` expõe `dataThrough` e `freshness`.
- Filtros reutilizáveis em `src/schemas/filter.schema.ts` (`baseFilterSchema` + primitivos `dateRange/period/type/category`). Novos módulos compõem via `.merge()`.
- `transaction.*`. Paginação via `helpers/pagination.ts` + `schemas/pagination.schema.ts`. Vincula `periodId` (período financeiro).

## Categories (`/categories`)

- `GET /categories/` listar (globais + custom + preferências) · `POST /categories/create` · `PUT /categories/update/:id` · `DELETE /categories/delete/:id`.
- `GET /categories/hidden` lista as globais que o usuário ocultou, por nome · `PUT /categories/show/:id` mostra de novo (id que não é de global: 404; já visível: devolve a categoria).
- Global não se exclui: `DELETE` nela só a oculta para o usuário, mesmo com lançamentos. Própria é excluída de fato, e só sem lançamento, recorrência ou orçamento (409).
- Categoria oculta não serve para registro novo nem para trocar a de um existente (404). Editar lançamento ou recorrente reenviando a categoria que ele já tem vale. A prévia da importação não sugere categoria oculta.
- Criar ou renomear com o nome de uma oculta (sem diferenciar maiúsculas): 400 `Já existe {nome} nas ocultas.`.
- `categories.*`. Globais: `userId=null`, `isGlobal=true`. Visibilidade: `user-category-preferences.repository`. Seed: `lib/seed-categories.ts` (`pnpm restore:categories`).

## Budgets (`/budgets`)

> F21: o módulo continua no back, mas o front não o usa e orçamentos saíram da fórmula do Saldo Livre. A remoção é tarefa separada.

- `POST /budgets/` criar · `GET /budgets/?periodId=` listar c/ progresso · `PUT /budgets/:id` · `DELETE /budgets/:id`.
- `budget.*`. 1 orçamento/categoria/usuário (409 se duplicado). Progresso calculado sobre transações do período. Status: safe/attention(≥75)/warning(≥90)/exceeded(≥100). Router usa `ensurePeriodExists`.

## Goals (`/goals`)

> F21: mesmo estado dos orçamentos. O módulo fica no back e o front não o usa.

- `POST /goals/` · `GET /goals/` · `GET /goals/:id` · `PUT /goals/:id` · `POST /goals/:id/add-amount` · `DELETE /goals/:id`.
- `goal.*`. Milestones 25/50/75/100 em `goal_milestones`. Progresso: `helpers/goal-progress.ts`.
- `add-amount` notifica milestones recém-atingidos (F9 — ver seção Notifications).

## Overview / Dashboard (`/overview`)

- `POST /overview/periods` períodos disponíveis · `POST /overview/dashboard` dados dashboard · insights. `GET /overview/planner` foi removido no F21.
- `overview.*`, `helpers/handlers/overview-handlers.ts`, `helpers/mappers.ts`. Schema `overview.schema.ts`.
- `GET /overview/forecast` (F1, refeito no F21) responde `{ freeBalance }` sempre para hoje, sem `periodId`: saldo atual das contas + outras entradas − recorrentes de saída − faturas, até o dia anterior ao próximo salário. `get-free-balance.use-case.ts`; fórmula, janela e confiança em `features/01-cash-flow-forecast.md`. Traz também `events` (os itens datados que somam no total) e `previous` (o Saldo Livre do mesmo dia do período anterior). O endpoint só lê; `previous` vem de `free_balance_snapshots`, gravada pelo cron diário.
- `GET /overview/insights?periodId=` gastos do período selecionado agrupados por `periodId` (cartão no período da fatura): `spending` (gasto, contas recorrentes que ainda caem, previsto, média dos até 5 períodos anteriores `comparable`, delta/signal), `history` (janela de 6 períodos, cada um com `categories`, `comparable`, `dataThrough` e `isOpen`) `categories` (valor, % do total, média e delta por categoria) e `zeroedCategories` (`{ categoryId, name, averageAmount }` do que tem média e não teve gasto no período). O atual e um futuro escolhido trazem cada um a própria previsão em `history`. Helper puro `helpers/period-insights.ts`. Substituiu a tendência por mês do calendário, totais de todo o histórico e melhor/pior mês.
  - `spending.samePoint` (`helpers/same-point.ts`): entradas e saídas até o mesmo ponto do período anterior. Cada conta do usuário, de qualquer tipo, ativa ou não, tem o próprio corte: o menor entre hoje, o último dia do período pedido e o `dataThrough` dela, quando tem. No período anterior o corte fica à mesma distância do início (em conta sem fatura a distância pode ser negativa: salário adiantado). Com o lado atual completo (corte no último dia do período pedido ou depois; no cartão, na véspera do fechamento ou depois), o lado anterior entra inteiro, até o fim do período ou do ciclo anterior: o mês mais longo não perde dias e não parece gasto maior. Cartão com fechamento e vencimento conta por fatura, não pela data do período: cada lado é o ciclo da única fatura que fecha nele (do fechamento anterior até o dela), porque a parcela antiga mantém a data da compra. O cartão sai dos dois lados quando o `dataThrough` não tem nada do ciclo atual (até o dia do fechamento que o abre, inclusive) ou quando o período pedido ou o anterior não tem exatamente um fechamento. Os fluxos de todas as contas são somados e então comparados. `through` é o corte mais recente entre as contas com lançamento em algum dos lados. `null` sem período anterior, sem lançamentos em um dos lados ou quando `through` é anterior ao início do período pedido. As prévias do dashboard não calculam.
- `GET /overview/insights/places?periodId=&categoryId=` onde o dinheiro da categoria foi gasto no período: até 5 `{ name, amount, count }`, da maior soma para a menor. Junta pelo nome limpo do estabelecimento (`transaction/helpers/place-name.ts`, `helpers/places.ts`); estorno de cartão abate, lugar sem saldo positivo sai, parcela prevista não entra. Categoria oculta responde normalmente. Período ou categoria de outro usuário, 404.
- A projeção de um período (realizado + recorrências previstas) e a renda esperada ficam no módulo interno `period-projection`, usado pelos insights e pelos alertas de gasto.
- Comparativo F4: endpoint `/overview/insights/comparison` removido em 2026-10-26 (absorvido por `/overview/insights`). O helper puro `helpers/comparative-insights.ts` segue em uso nas prévias do dashboard e fornece `signalOf`/`deltaOf`.
- `GET /transactions/subscriptions` (F3) detector de assinaturas: `subscription.service.ts` + helper puro `helpers/subscription-detector.ts`. Heurística sobre transactions (≥3 ocorrências, valor ±10%, cadência semanal/mensal/anual), exclui já-recorrentes. Read-only.

## Recurring Transactions (`/recurring-transactions`)

- CRUD de transações recorrentes (`daily|weekly|monthly|yearly`, parcelas).
- `recurring-transaction.*`. Recorrência é só previsão desde o F21: criá-la não gera transação. **Scheduler:** `processRecurringTransactions()` (job diário em `jobs/scheduled-jobs.ts`) só avança `nextExecution` e `executedInstallments`, para manter lembretes e parcelas.
- `POST /recurring-transactions/from-subscription` (F10) converte candidato do detector F3 em recorrente: `convertSubscriptionToRecurringService` (subscription.service). 409 se título normalizado já existe ativo; `startDate` avançada p/ futuro (evita relançar despesa já registrada). Ver `specs/features/09-subscription-to-recurring.md`.
- `GET /recurring-transactions/suggestions` sugere recorrências a partir dos lançamentos que se repetem. Não grava nada. Regras em `specs/features/09-subscription-to-recurring.md`, seção "Sugestões e cadastro em lote". Limites conhecidos (nome diferente do extrato, título editado, marca ampla) na mesma página.
- `POST /recurring-transactions/from-suggestions` cria em lote, de 1 a 50 itens, ou todos ou nenhum. Ordem e erros na mesma seção.
- `GET /recurring-transactions` devolve em cada item `lastPayment: { occurrenceDate, date, amount } | null`, o lançamento ligado mais recente. Na mensal, `occurrenceDate` é o dia da recorrência a até 7 dias do lançamento; sem ele, e nas demais frequências, é a própria data.
- **Ligação automática:** `POST /transactions/import` preenche `recurringTransactionId` na saída nova, de conta corrente ou cartão, que paga uma recorrência ativa, de saída e mensal. Exige a mesma conta (recorrência sem conta, ou com conta desativada, vale a padrão), a mesma chave de título, não vazia, valor até 30% diferente do da recorrência e uma ocorrência a até 7 dias ainda sem lançamento ligado. Com mais de um par, vale a data mais próxima e depois o valor mais próximo; cada ocorrência recebe um só. Parcela de compra (`Parcela x/y`) não liga a recorrência sem `totalInstallments`. A linha que confirma um lançamento digitado à mão (`duplicateOf`) liga esse lançamento, se ele ainda não tiver vínculo: valem a data dele, o valor do extrato e a chave do título digitado ou do extrato. Linha que vira transferência ou movimento de caixinha, ou que confirma uma transferência, não é ligada. A ligação não muda período, categoria, vencimento da fatura nem valor (`recurring-transaction/helpers/payment-match.ts`).

## Notifications (`/notifications`) — F2/F8/F9

- `GET /notifications?unreadOnly=&page=&limit=` paginado · `PATCH /notifications/:id/read` · `PATCH /notifications/read-all`.
- **F21:** o job de alertas de orçamento e o de alertas de gasto saíram do scheduler (a lista dos jobs que rodam está em `01-architecture.md`). Criar, apagar ou importar transação também não dispara alerta de gasto. `notifyGoalMilestones` continua ligado a `POST /goals/:id/add-amount`, que o front não chama mais.
- **Lembrete de check-in (F21):** `processCheckInReminders` (cron diário) envia `check_in_reminder` quando alguma conta ativa está `stale` ou `empty`, no máximo um por usuário a cada 7 dias. O push abre `/check-in`. `dedupeKey` `check-in:<userId>:<yyyy-MM-dd>`.
- **Migrado para `src/modules/notification/`** (piloto da estrutura modular — ver `06`): use-cases 1-operação, repositório + interface no módulo, `notification.paths.ts` próprio. `processBudgetAlerts` continua exportado pelo módulo, mas não está em `JOBS` (`jobs/scheduled-jobs.ts`) desde o F21, então não roda. Idempotência via `notifications.dedupeKey` unique. Geração reusa `getBudgetProgressService`.
- **F8 lembrete de contas:** `processBillReminders` (bill-reminder.service) no mesmo scheduler — despesas recorrentes ativas com `nextExecution` em ≤3 dias → `type: bill_reminder`. Ocorrência já paga por um lançamento ligado não é lembrada. Ver `specs/features/07-bill-reminders.md`.
- **F9 milestones de meta:** `notifyGoalMilestones` (notification.service) chamado por `addAmountToGoalService` quando milestone 25/50/75/100 é recém-atingido → `type: goal_milestone`. Falha de notificação não quebra o add-amount. Ver `specs/features/08-goal-milestone-alerts.md`.
- **Transação criada:** `notifyTransactionCreated` no `createTransactionUseCase` (e hora extra) → `transaction_income` / `transaction_expense`. Título/mensagem com valor e data. Push leva `url=/transactions?id=<id>`, `icon` e `relatedId`. Ver `specs/features/10-transaction-created-alerts.md`.

## Accounts (`/accounts`)

- CRUD de contas e cartões. `PUT /accounts/:id/open-bill` informa quanto falta pagar da fatura aberta (`card_open_bills`). `POST /accounts/:id/bill-payment` marca a fatura que vence na data como paga e `DELETE /accounts/:id/bill-payment/:dueDate` volta para pendente (`card_bill_payments`).
- `GET /overview/card-bills` lista as faturas (abertas do período atual e as do período nos demais) e `GET /overview/card-bills/history` devolve o histórico mensal de um cartão com as compras parceladas. `GET /overview/money-flow?periodId=` devolve o caminho do dinheiro do período, com as faturas pagas por cartão.

## Transfers (`/transfers`)

- `GET /transfers/?periodId=` lista as transferências do período (padrão: o atual) · `POST /transfers/` cria · `DELETE /transfers/:id` remove.
- Só entre contas correntes e caixinhas. A transferência não é receita nem despesa: entra apenas no saldo das duas contas. Código em `src/modules/transfer/`.

## Financial Periods (`/user/financial-periods`)

- `GET /user/financial-periods` lista · `GET /user/financial-periods/:periodId` busca um · `POST .../start` primeiro acesso (início do período atual e data prevista exclusiva; 409 depois dele) · `POST .../close` fecha o aberto no último dia e abre o seguinte · `PATCH .../open` ajusta a data prevista do aberto · `POST .../reopen` desfaz o último fechamento.
- `GET /overview/periods` devolve os períodos disponíveis para os seletores, com `isStored` quando o período está gravado.
- `endDate` é exclusivo (ver `03-domain-model`). Serviço: `financial-period.service` + `helpers/` (`timeline`, `reshape`, `rebucket`).
- Também há `financial-period.service` + `financial-period.repository` + `helpers/financial-period.ts` para o período calculado pelo calendário.
- Middleware `ensurePeriodExists` (`middlewares/auto-period-creation.ts`): garante período atual + 1 futuro por request autenticado.
- Timezone fixo America/Sao_Paulo. Período = `financialDayStart`..`financialDayEnd` do usuário (pode cruzar meses).

## Infra transversal

- `middlewares/`: `auth`, `validate`, `error-handler`, `security` (helmet/cors/rate-limit), `sanitize`, `auto-period-creation`.
- `helpers/`: `response-handler` (ResponseHandler), `errors` (isHttpError), `dates`, `pagination`, `token`, `bcrypt`.
- `lib/`: `logger`, `axios-instance`, `seed-categories`.
- Geração front: `kubb.config.ts`, `orval.config.ts`, `openapi.json` → `pnpm api:generate`.
- **`openapi.json`:** gerado por `pnpm openapi:gen` (zod-to-openapi, task I1 — ver `specs/features/00-openapi-generator.md`). Hoje ainda manual/podre até I1. Nunca editar à mão.
