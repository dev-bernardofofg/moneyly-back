-- Reverte 0029: só remove os índices únicos, nenhum dado muda. Rodar à mão; o migrator não lê esta pasta.
-- Depois, apagar a linha 0029 de drizzle.__drizzle_migrations e voltar o código para antes da migração.
DROP INDEX IF EXISTS "budgets_user_category_unique";
DROP INDEX IF EXISTS "user_category_preferences_user_category_unique";
