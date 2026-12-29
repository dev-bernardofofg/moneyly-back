# Migrations

## Regras

- O migrator do drizzle **não compara hash**: aplica toda migration cujo `when` do journal seja maior
  que o `created_at` do último registro em `drizzle.__drizzle_migrations`. Um `when` menor que o da
  anterior faz a migration ser pulada em silêncio em qualquer banco que já passou dela.
  `__tests__/unit/infra/migration-journal.test.ts` falha se o journal sair de ordem.
- Nunca escreva `when` à mão; use `pnpm db:generate`. Se o relógio da máquina estiver atrás do
  último `when`, o teste acima acusa.
- Nunca altere o conteúdo de uma migration já aplicada em produção: o hash muda e o `db:baseline`
  registraria uma linha nova. O teste fixa o hash das migrations 0000 a 0024.
- Escreva migration reexecutável (`IF NOT EXISTS`, guarda em `DO $$`): produção já recebeu
  migrations aplicadas à mão.
- Constraint nova em tabela com dado: `NOT VALID` e um `VALIDATE` à parte. Um índice único não aceita
  `NOT VALID`; antes dele, rode o pré-check.
- Toda migration que apaga ou converte dado tem um `.down.sql` em `src/infra/db/rollbacks/`
  (rodado à mão; o migrator não lê a pasta).
- `schema.ts`, snapshots e migrations precisam concordar. O CI roda `drizzle-kit check`, um
  `generate` que não pode gerar nada e `__tests__/integration/schema-migrations-drift.test.ts`.
- O prefixo numérico vem da posição no journal. Com lacuna (a 0028 foi escolhida para não colidir com
  migrations de PRs abertos), renomeie o prefixo da próxima se ele colidir.

## Ordem de merge com migrations de outros PRs

O migrator pula qualquer migration cujo `when` seja menor que o do último registro. A 0028 tem `when`
maior que o das migrations 0025 e 0026 do PR de integridade de categorias (e da possível 0027). Então:

- Faça o merge **e migre** os outros PRs antes da 0028, ou rode tudo no mesmo `db:migrate`.
  Se a 0028 for migrada primeiro em produção, o `db:migrate` seguinte **não** aplica 0025 e 0026.
- Se a ordem for inevitável, aumente o `when` das migrations atrasadas para acima do da 0028
  (só vale enquanto elas não foram aplicadas em lugar nenhum).
- Quem faz o merge por último resolve o conflito do `_journal.json` (entradas e `idx`) e regenera o
  snapshot do schema final; sem isso o `generate` do CI acusa diferença.
- `pnpm db:status --check` no alvo, depois do merge, confirma o que será aplicado.

## Snapshots do drizzle-kit

Existem `0000`-`0005`, `0024` e de `0028` a `0035`. As intermediárias nunca foram geradas (o schema foi aplicado
por `push` e SQL à mão). O `0024` é o schema atual como baseline; o `generate` compara com o último.
Quando outro PR trouxer migrations 0025-0027 sem snapshot, regenere o snapshot do schema final
depois do merge e confira com `pnpm db:check` e um `pnpm db:generate` que não gere nada.

## Estado conhecido de produção (conferido em 2026-12-22)

- `drizzle.__drizzle_migrations` tem linhas até a 0022 (0006 e 0007 inseridas à mão).
- 0005, 0023 e 0024 estão aplicadas mas sem registro; 0023 e 0024 são reexecutáveis.
- `pnpm db:status` mostra o que o `db:migrate` aplicaria: com esse estado, 0023, 0024 e as novas
  (as duas primeiras viram no-op e passam a ficar registradas). A 0005 aparece como "sem registro que
  o migrator não aplica": está certa, já existe no banco.
- Os `when` da 0006 e da 0007 foram corrigidos no journal. Produção tem linhas posteriores, então o
  migrator não reexecuta nem pula nada nela. Um banco cujo último registro é exatamente a 0005 e que
  já tem o conteúdo da 0006/0007 (aplicado à mão) as reexecutaria agora; a 0007 tem guarda só parcial
  (o `ADD CONSTRAINT` falha na segunda vez). Esse não é o caso de produção; se existir outro, rode `db:baseline` antes.

## `db:baseline`

Registra migrations que o banco já tem, sem rodar o SQL. Ensaio por padrão: imprime o banco e confere
se as tabelas, colunas, índices e constraints de cada migration existem. `--confirm` grava, numa
transação, só se tudo conferir; migration sem objeto a conferir (0012) exige `--allow-unverified` e
conferência manual.

## 0028: constraints de domínio

`src/infra/db/prechecks/0028_domain_constraints.precheck.sql` (somente leitura) conta, por
constraint, as linhas atuais que a violariam. Constraints `CHECK` valem em todo `UPDATE` da linha,
mesmo sem mexer na coluna: uma linha antiga inválida passa a falhar ao ser editada (erro 400, código
`23514`) até ser corrigida. Com o pré-check zerado, `0028_domain_constraints.validate.sql` valida as
linhas antigas.

Ficaram de fora: FK composto `(user_id, id)` para `account_id` e `CHECK` de
`financial_periods.end_date > start_date` (a 0028 aceita `>=`: não foi conferido se existe período
com início igual ao fim). A unicidade de `budgets` e `user_category_preferences` saiu na 0029.

## 0029 a 0034: unicidade, índices e chave de idempotência

| Migration                                      | Achado  | O que cria                                                                                                        | Pré-check e limpeza                                                                                                                  |
| ---------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 0029 `budget_category_unique`                  | BLOG-15 | único `(user_id, category_id)` em `budgets` e `user_category_preferences`                                         | `prechecks/0029_*`; `pnpm db:dedupe-budgets` apaga as cópias (fica a atualizada por último)                                          |
| 0030 `period_timeline_constraints`             | BLOG-23 | `btree_gist`; exclusão `DEFERRABLE` de um aberto por usuário e de intervalo sobreposto em `financial_periods`     | `prechecks/0030_*`; sem limpeza automática (mexer em período move lançamentos)                                                       |
| 0031 `account_and_global_category_names`       | BCON-06 | único `(user_id, lower(name)) WHERE is_active` em `accounts`; único `lower(name) WHERE is_global` em `categories` | `prechecks/0031_*`; `pnpm db:dedupe-accounts` renomeia "Nome (2)"; `pnpm db:dedupe-global-categories` junta as cópias na mais antiga |
| 0032 `query_indexes`                           | OPS-07  | índices de consulta e de FK com cascata                                                                           | `prechecks/0032_*.explain.sql` para medir antes e depois                                                                             |
| 0033 `idempotency_keys_transactions_transfers` | BLOG-27 | coluna `idempotency_key` e único `(user_id, idempotency_key)`                                                     | nada a limpar (linhas antigas são NULL)                                                                                              |
| 0034 `idempotency_key_recurring_transactions`  | BCON-02 | idem, em `recurring_transactions`                                                                                 | nada a limpar                                                                                                                        |

Com duplicata no banco, 0029, 0030 e 0031 **não falham**: emitem `WARNING`, pulam a constraint e ficam
registradas como aplicadas. O arquivo `.sql` é reexecutável (`psql -f`): depois da limpeza, rode-o de
novo e o índice nasce. O pré-check traz uma consulta que confirma que cada índice existe. A 0030 é
`DEFERRABLE INITIALLY DEFERRED` porque `extend-overdue` e `reshape-timeline` alargam, recortam e
apagam períodos em vários comandos da mesma transação; a violação (`23P01`) só aparece no commit e o
error handler a devolve como 409. Os scripts de limpeza (`src/scripts/dedupe-*.ts`) fazem ensaio por
padrão; `--confirm --expect-host=<host>` grava. Cada migration tem `.down.sql` em `rollbacks/`.

Ordem em produção: pré-checks, limpeza (se algum pré-check trouxer linha), `db:migrate`, conferir os
índices, back, front (`specs/operations/release-order.md`, "coluna nova nullable").

### Chave de idempotência

`POST /transactions/create`, `POST /transfers`, `POST /recurring-transactions` e
`POST /recurring-transactions/from-subscription` aceitam o campo opcional `idempotencyKey` (texto de
1 a 128 caracteres) no corpo. A chave é do usuário: o mesmo texto de outro usuário é outra chave.
Reenviar a chave devolve a linha já criada (mesmo `201` e corpo), sem validar, notificar nem assentar
de novo; dois envios simultâneos com a mesma chave resultam numa linha. Sem a chave o comportamento é o
de antes, então cliente antigo continua funcionando, mas sem proteção. A chave **não** compara o
payload: reenviar a mesma chave com outros valores devolve a linha original. Duas conversões
simultâneas da mesma assinatura de um cliente que não manda a chave ainda podem gravar duas
recorrências.

## 0035: Saldo Livre diário

`0035_free_balance_snapshots` cria a tabela `free_balance_snapshots`, vazia, com a chave primária, a FK
para `users` (cascata), o `CHECK` de `confidence` e o índice único
`free_balance_snapshots_user_day_unique (user_id, day)`. Não toca em dado existente: não há limpeza, e o
pré-check (`prechecks/0035_*`, somente leitura) só lista os índices depois de migrar. O SQL é
reexecutável: tabela e índice com `IF NOT EXISTS`, FK guardada em `DO $$`. Se a tabela já existir, o
`CREATE TABLE` é pulado inteiro, sem conferir colunas nem o `CHECK`.

`rollbacks/0035_*.down.sql` apaga a tabela e os valores gravados. Antes de rodar, volte o código do
back; depois, apague a linha da 0035 em `drizzle.__drizzle_migrations`.

Ordem em produção: `db:migrate`, merge do back, front. A migration vem antes do merge porque
`GET /overview/forecast` e o cron diário usam a tabela.

## 0038: chave do extrato na recorrência

`0038` acrescenta `recurring_transactions.statement_key`, `text` nullable, com `ADD COLUMN IF NOT EXISTS`.
Não toca em dado existente.

Ordem em produção: `db:migrate`, merge do back, front. Com o merge antes do migrate, toda leitura de
recorrências pede uma coluna que não existe: as rotas que as leem respondem `500`, inclusive o
`POST /transactions/import` com saída, e os jobs de recorrência e de lembrete falham.

Rollback: reverter o back. A coluna pode ficar.
