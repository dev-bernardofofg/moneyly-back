# Backup, restauração e rollback de dados

O banco é Postgres no Neon. Rollback de **código** é redeploy do build anterior na Vercel; o de
**dados** só existe se houver cópia anterior ao dano. Este documento diz como fazer e testar essa
cópia. O que depende do plano do Neon está marcado "dono confere".

## 1. Antes de migration ou script destrutivo

Destrutivas: 0006 (preenche `month/year = 0`), 0007 (apaga períodos duplicados), 0012 (centavos),
0017 (apaga `users.monthly_income`), `db:reset-user`, `db:convert-savings`, `db:open-periods`.

1. Neon, console do projeto, Branches: crie um branch do branch principal, nome
   `pre-<migration-ou-script>-AAAA-MM-DD`. É instantâneo e copia o estado do momento.
2. Anote o nome do branch no PR ou na nota de release.
3. Rode a migration/script. Confira com `pnpm db:status`.
4. Apague o branch só depois de a release se provar boa (um branch vive no mesmo projeto e conta:
   não protege contra perda do projeto; para isso, use a seção 3).

## 2. Restaurar

- **Do branch criado na seção 1:** no console, restaure o branch principal a partir do branch (ou
  aponte a `DATABASE_URL` do back para o branch, se o corte for temporário). Dono confere: o fluxo
  exato do console e o que ele faz com o histórico mudam por plano.
- **De um ponto no tempo:** a janela de recuperação (PITR) depende do plano. Dono confere no console
  qual é a janela e se o plano atual a tem.
- **De um dump:** crie um banco vazio e rode
  `pg_restore --no-owner --clean --if-exists -d "<url-do-destino>" arquivo.dump`.
  Depois `pnpm db:status` com a URL do destino: o banco restaurado precisa mostrar zero pendentes
  (ou só as migrations posteriores ao dump).

## 3. Cópia fora do Neon

Dump lógico periódico, guardado fora do projeto Neon (outro serviço de armazenamento do dono):

```bash
# Use a string de conexão direta (sem pooler). A senha vem do ambiente, nunca do repositório.
pg_dump --format=custom --no-owner --file="moneyly-$(date +%F).dump" "$DATABASE_URL_DIRECT"
```

Retenção sugerida: 7 diários e 4 semanais. O dump contém dados pessoais e financeiros: guarde cifrado
e remova na retenção (LGPD). Quanto tempo um dado apagado ainda existe nos backups é essa retenção.

## 4. Teste de restauração (trimestral)

1. Crie um banco descartável (branch novo no Neon ou Postgres local).
2. Restaure o dump mais recente (seção 2).
3. `pnpm db:status` com a URL desse banco; `pnpm test:integration` só contra banco de teste local.
4. Registre a data e o resultado. Sem restauração testada, não há backup confiável.

## 5. Desfazer uma migration

Os `.down.sql` ficam em `src/infra/db/rollbacks/` e rodam à mão; o migrator não os lê:

| Migration              | Down                               | Observação                                                                |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| 0012 centavos          | `0012_money_in_cents.down.sql`     | desatualizado em relação às colunas criadas depois; revisar antes de usar |
| 0022 `card_open_bills` | `0022_card_open_bills.down.sql`    | apaga os valores informados                                               |
| 0028 constraints       | `0028_domain_constraints.down.sql` | só remove constraints; nenhum dado muda                                   |
| 0017 `monthly_income`  | não existe                         | valor antigo perdido sem backup                                           |

Depois de rodar um down, apague a linha da migration em `drizzle.__drizzle_migrations` e volte o
código para antes dela.

## O que o repositório não resolve

- Plano do Neon, janela de PITR, cópia fora do Neon e o armazenamento do dump: decisão e custo do
  dono.
- Agendar o dump (cron em outro serviço): infraestrutura nova, não criada aqui.
