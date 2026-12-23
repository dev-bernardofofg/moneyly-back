-- Reverte 0031: só remove os índices únicos, nenhum dado muda. Rodar à mão; o migrator não lê esta pasta.
-- Depois, apagar a linha 0031 de drizzle.__drizzle_migrations e voltar o código para antes da migração.
DROP INDEX IF EXISTS "accounts_user_name_unique";
DROP INDEX IF EXISTS "categories_global_name_unique";
