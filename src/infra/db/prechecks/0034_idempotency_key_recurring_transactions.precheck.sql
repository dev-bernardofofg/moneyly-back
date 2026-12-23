-- Somente leitura. A migration 0034 só acrescenta uma coluna nula e uma constraint única sobre ela:
-- não há dado existente que a impeça e não há limpeza. Depois de migrar, confira:
SELECT column_name, is_nullable FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'recurring_transactions' AND column_name = 'idempotency_key';

SELECT conname FROM pg_constraint WHERE conname = 'recurring_transactions_user_idempotency_key_unique';

-- Duplicatas já gravadas por duplo envio (não impedem a migration; é o que o usuário ainda precisa apagar):
SELECT user_id, lower(title) AS title, amount, frequency, count(*) AS copies, array_agg(id ORDER BY created_at) AS ids
FROM recurring_transactions WHERE is_active
GROUP BY user_id, lower(title), amount, frequency, day_of_month, day_of_week HAVING count(*) > 1;
