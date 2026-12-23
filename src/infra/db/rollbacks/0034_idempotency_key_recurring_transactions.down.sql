-- Reverte 0034: remove a constraint e a coluna de chave (as chaves gravadas se perdem; as recorrências
-- ficam). Rodar à mão; o migrator não lê esta pasta.
-- Antes: voltar o código para antes da migração. Depois: apagar a linha 0034 de drizzle.__drizzle_migrations.
ALTER TABLE "recurring_transactions" DROP CONSTRAINT IF EXISTS "recurring_transactions_user_idempotency_key_unique";
ALTER TABLE "recurring_transactions" DROP COLUMN IF EXISTS "idempotency_key";
