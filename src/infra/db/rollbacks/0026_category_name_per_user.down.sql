-- Reverte 0026: remove a unicidade de nome por usuário. Rodar à mão; o migrator não lê esta pasta.
-- Depois, apagar a linha 0026 de drizzle.__drizzle_migrations e voltar o código para antes da migração.
DROP INDEX IF EXISTS "categories_user_name_unique";
