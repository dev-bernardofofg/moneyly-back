-- Somente leitura. Esta migration (0032) só cria índices: não há dado que a impeça nem limpeza.
-- Depois de migrar, confira que os índices existem. Para medir o ganho: 0032_query_indexes.explain.sql.
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public' AND indexname IN (
  'transactions_user_date_idx', 'transactions_period_id_idx', 'transactions_category_id_idx',
  'notifications_user_created_idx', 'notifications_user_unread_idx', 'notifications_period_id_idx',
  'refresh_tokens_user_id_idx', 'recurring_transactions_active_next_execution_idx'
) ORDER BY indexname;
