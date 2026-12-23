-- Somente leitura. A migration 0033 só acrescenta uma coluna nula e uma constraint única sobre ela:
-- não há dado existente que a impeça e não há limpeza. Depois de migrar, confira:
SELECT table_name, column_name, is_nullable FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'idempotency_key' AND table_name IN ('transactions', 'transfers');

SELECT conname FROM pg_constraint
WHERE conname IN ('transactions_user_idempotency_key_unique', 'transfers_user_idempotency_key_unique');
