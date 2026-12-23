-- Um orçamento e uma preferência por (usuário, categoria). Com duplicata no banco o índice não nasce:
-- a migration avisa e segue, fica registrada como aplicada, e o índice sai ao rodar este arquivo de
-- novo depois da limpeza (src/infra/db/prechecks/0029_*, pnpm db:dedupe).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'budgets_user_category_unique') THEN
    NULL;
  ELSIF EXISTS (SELECT 1 FROM "budgets" GROUP BY "user_id", "category_id" HAVING count(*) > 1) THEN
    RAISE WARNING 'budgets_user_category_unique NÃO criado: há orçamentos duplicados. Limpe e rode este arquivo de novo.';
  ELSE
    CREATE UNIQUE INDEX "budgets_user_category_unique" ON "budgets" USING btree ("user_id","category_id");
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'user_category_preferences_user_category_unique') THEN
    NULL;
  ELSIF EXISTS (SELECT 1 FROM "user_category_preferences" GROUP BY "user_id", "category_id" HAVING count(*) > 1) THEN
    RAISE WARNING 'user_category_preferences_user_category_unique NÃO criado: há preferências duplicadas. Limpe e rode este arquivo de novo.';
  ELSE
    CREATE UNIQUE INDEX "user_category_preferences_user_category_unique" ON "user_category_preferences" USING btree ("user_id","category_id");
  END IF;
END $$;
