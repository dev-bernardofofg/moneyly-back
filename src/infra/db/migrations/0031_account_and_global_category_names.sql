-- Nome único entre as contas ativas do usuário (sem diferenciar maiúsculas) e entre as categorias
-- globais. Com duplicata no banco o índice não nasce: a migration avisa e segue, fica registrada como
-- aplicada, e o índice sai ao rodar este arquivo de novo depois da limpeza
-- (src/infra/db/prechecks/0031_*, pnpm db:dedupe-accounts, pnpm db:dedupe-global-categories).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'accounts_user_name_unique') THEN
    NULL;
  ELSIF EXISTS (
    SELECT 1 FROM "accounts" WHERE "is_active" GROUP BY "user_id", lower("name") HAVING count(*) > 1
  ) THEN
    RAISE WARNING 'accounts_user_name_unique NÃO criado: há contas ativas com o mesmo nome. Limpe e rode este arquivo de novo.';
  ELSE
    CREATE UNIQUE INDEX "accounts_user_name_unique" ON "accounts" USING btree ("user_id",lower("name")) WHERE "accounts"."is_active";
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'categories_global_name_unique') THEN
    NULL;
  ELSIF EXISTS (
    SELECT 1 FROM "categories" WHERE "is_global" GROUP BY lower("name") HAVING count(*) > 1
  ) THEN
    RAISE WARNING 'categories_global_name_unique NÃO criado: há categorias globais com o mesmo nome. Limpe e rode este arquivo de novo.';
  ELSE
    CREATE UNIQUE INDEX "categories_global_name_unique" ON "categories" USING btree (lower("name")) WHERE "categories"."is_global";
  END IF;
END $$;
