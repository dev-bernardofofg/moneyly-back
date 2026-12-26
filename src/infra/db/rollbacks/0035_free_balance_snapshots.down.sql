-- Reverte 0035: remove a tabela do Saldo Livre diário (os valores gravados se perdem). Rodar à mão; o
-- migrator não lê esta pasta.
-- Antes: voltar o código para antes da migração. Depois: apagar a linha 0035 de drizzle.__drizzle_migrations.
DROP TABLE IF EXISTS "free_balance_snapshots";
