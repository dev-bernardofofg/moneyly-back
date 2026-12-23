# Ordem de release: back, front e banco

Back e front são projetos Vercel separados, cada um publicado no push em `main`. A migration
**não** faz parte do deploy: é um passo manual (`specs/operations/migration-deploy.md`).

## Ordem por tipo de mudança

| Mudança                                                    | Ordem                                                                                     | Rollback                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------ |
| Campo novo na resposta, endpoint novo                      | migration aditiva, back, regenerar hooks no front, front                                  | reverter o front; o back pode ficar        |
| Coluna nova nullable ou com default                        | migration, back, front                                                                    | `DROP COLUMN` só depois de reverter o back |
| Coluna `NOT NULL` ou constraint nova                       | backfill, constraint `NOT VALID`, back que já grava, `VALIDATE`                           | remover a constraint; o dado gravado fica  |
| Remoção de campo ou coluna                                 | front para de ler, back para de ler, depois a migration (ex.: 0017)                       | irreversível sem backup                    |
| Mudança de semântica dos dados (ex.: `end_date` exclusivo) | back e front que entendem as duas formas, script com `--confirm`, depois remover o legado | só com backup anterior ao script           |

Regra de convivência: toda mudança de contrato é **aditiva**. Uma aba aberta com o bundle antigo
continua chamando a API nova até recarregar; não existe verificação de versão mínima do cliente.

## Checklist de release com migration

1. Classifique a mudança na tabela acima e siga a ordem dela.
2. Migration escrita para rodar com o back **antigo** ainda no ar (aditiva, ou `NOT VALID`).
3. Backup do banco antes de qualquer migration destrutiva: `specs/operations/backup-restore.md`.
4. `pnpm db:status` com a `DATABASE_URL` do alvo (só leitura): confira o host, os pendentes e se há
   migration "sem registro que o migrator não aplica".
5. `pnpm db:migrate`, depois `pnpm db:status --check` (deve sair 0).
6. Publicar o back (merge em `main`), depois o front.
7. Se a migration criou constraint `NOT VALID`: rodar o pré-check, corrigir os dados e só então o
   `VALIDATE` (`src/infra/db/prechecks/`).

A migration não roda sozinha no deploy: ver `specs/operations/migration-deploy.md`.

## Pendente fora do repositório

- Cabeçalho de versão do cliente com resposta `426` abaixo de um mínimo e aviso "nova versão" no
  front: precisa de mudança nos dois repositórios e decisão de produto.
