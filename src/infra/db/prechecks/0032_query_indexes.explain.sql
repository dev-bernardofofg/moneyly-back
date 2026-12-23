-- Somente leitura (EXPLAIN sem ANALYZE não executa a consulta). OPS-07 pede medir antes de indexar:
-- rode ANTES e DEPOIS da migração 0032, no banco real, e compare o plano (Seq Scan x Index Scan) e o
-- custo. Troque :user_id e :period_id por um usuário e um período reais. Com poucas linhas o
-- planner pode preferir Seq Scan mesmo com o índice: o ganho aparece com a tabela crescendo.
-- Para ver os dados reais do plano, troque EXPLAIN por EXPLAIN (ANALYZE, BUFFERS) só em SELECT.

-- Lista de transações do período, mais recentes primeiro
EXPLAIN SELECT * FROM transactions WHERE user_id = :'user_id' AND date >= now() - interval '60 days' ORDER BY date DESC LIMIT 20;
EXPLAIN SELECT * FROM transactions WHERE period_id = :'period_id';

-- Notificações do usuário
EXPLAIN SELECT * FROM notifications WHERE user_id = :'user_id' ORDER BY created_at DESC LIMIT 20;
EXPLAIN SELECT count(*) FROM notifications WHERE user_id = :'user_id' AND NOT is_read;

-- Refresh tokens do usuário
EXPLAIN SELECT * FROM refresh_tokens WHERE user_id = :'user_id';

-- Cron das recorrências
EXPLAIN SELECT * FROM recurring_transactions WHERE is_active AND next_execution <= now();

-- Cascata: o que o Postgres varre ao apagar um período ou uma categoria
EXPLAIN SELECT 1 FROM transactions WHERE period_id = :'period_id' LIMIT 1;
EXPLAIN SELECT 1 FROM notifications WHERE period_id = :'period_id' LIMIT 1;

-- Uso dos índices desde o último reset das estatísticas (depois de alguns dias em produção)
SELECT relname AS table_name, indexrelname AS index_name, idx_scan
FROM pg_stat_user_indexes WHERE schemaname = 'public' ORDER BY idx_scan;
