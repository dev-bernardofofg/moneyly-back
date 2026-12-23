-- Somente leitura. Rodar no banco de produção ANTES de `pnpm db:migrate` (migration 0029).
-- Cada consulta lista os grupos que impediriam o índice único. Zero linhas = pode migrar.
-- Com linhas: `pnpm db:dedupe-budgets` (ensaio por padrão) apaga as cópias e deixa a atualizada por último.

-- 1) Orçamentos duplicados por (usuário, categoria)
SELECT user_id, category_id, count(*) AS copies, array_agg(id ORDER BY updated_at DESC) AS ids
FROM budgets GROUP BY user_id, category_id HAVING count(*) > 1;

-- 2) Preferências de categoria duplicadas por (usuário, categoria)
SELECT user_id, category_id, count(*) AS copies, array_agg(id ORDER BY updated_at DESC) AS ids
FROM user_category_preferences GROUP BY user_id, category_id HAVING count(*) > 1;

-- 3) Estado dos índices (depois da migração): as duas linhas devem existir
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('budgets_user_category_unique', 'user_category_preferences_user_category_unique');
