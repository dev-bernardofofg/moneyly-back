-- Somente leitura. A migration 0035 só cria uma tabela vazia, com a FK, o CHECK e o índice único dela:
-- não há dado existente que a impeça e não há limpeza. Depois de migrar, confira (a chave primária e
-- free_balance_snapshots_user_day_unique):
SELECT indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'free_balance_snapshots'
ORDER BY indexname;
