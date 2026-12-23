-- Somente leitura. Rodar no banco de produção ANTES de `pnpm db:migrate` (migration 0031).
-- Zero linhas nas duas primeiras consultas = os índices nascem na migration.
-- Com linhas: `pnpm db:dedupe-accounts` renomeia as contas repetidas ("Nome (2)"), sem apagar nada;
-- `pnpm db:dedupe-global-categories` junta as categorias globais repetidas na mais antiga, movendo
-- lançamentos, recorrências, orçamentos e preferências. Os dois fazem ensaio por padrão.

-- 1) Contas ativas com o mesmo nome (sem diferenciar maiúsculas) para o mesmo usuário
SELECT user_id, lower(name) AS name, count(*) AS copies, array_agg(id ORDER BY is_default DESC, created_at) AS ids
FROM accounts WHERE is_active GROUP BY user_id, lower(name) HAVING count(*) > 1;

-- 2) Categorias globais com o mesmo nome, e quanto cada cópia tem de dado ligado
SELECT lower(c.name) AS name, c.id, c.created_at,
       (SELECT count(*) FROM transactions t WHERE t.category_id = c.id) AS transactions,
       (SELECT count(*) FROM recurring_transactions r WHERE r.category_id = c.id) AS recurring,
       (SELECT count(*) FROM budgets b WHERE b.category_id = c.id) AS budgets,
       (SELECT count(*) FROM user_category_preferences p WHERE p.category_id = c.id) AS preferences
FROM categories c
WHERE c.is_global AND lower(c.name) IN (
  SELECT lower(name) FROM categories WHERE is_global GROUP BY lower(name) HAVING count(*) > 1
)
ORDER BY lower(c.name), c.created_at;

-- 3) Estado dos índices (depois da migração): as duas linhas devem existir
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public' AND indexname IN ('accounts_user_name_unique', 'categories_global_name_unique');
