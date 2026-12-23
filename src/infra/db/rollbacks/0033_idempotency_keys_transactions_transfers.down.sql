-- Reverte 0033: remove as constraints e as colunas de chave (as chaves gravadas se perdem; as
-- transações e transferências ficam). Rodar à mão; o migrator não lê esta pasta.
-- Antes: voltar o código para antes da migração. Depois: apagar a linha 0033 de drizzle.__drizzle_migrations.
ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "transactions_user_idempotency_key_unique";
ALTER TABLE "transfers" DROP CONSTRAINT IF EXISTS "transfers_user_idempotency_key_unique";
ALTER TABLE "transactions" DROP COLUMN IF EXISTS "idempotency_key";
ALTER TABLE "transfers" DROP COLUMN IF EXISTS "idempotency_key";
