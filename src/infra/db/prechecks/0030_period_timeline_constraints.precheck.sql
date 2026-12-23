-- Somente leitura. Rodar no banco de produção ANTES de `pnpm db:migrate` (migration 0030).
-- Zero linhas nas três primeiras consultas = as constraints nascem na migration.
-- Não existe limpeza automática: corrigir período mexe em lançamentos e notificações. Cada caso
-- precisa de decisão do dono (fechar um dos abertos, ou ajustar início/fim do período sobreposto).

-- 1) Usuários com mais de um período aberto (expected_end preenchido)
SELECT user_id, count(*) AS open_periods, array_agg(id ORDER BY start_date) AS period_ids
FROM financial_periods WHERE expected_end IS NOT NULL
GROUP BY user_id HAVING count(*) > 1;

-- 2) Períodos com fim antes do início (a tsrange da constraint não aceita)
SELECT id, user_id, start_date, end_date FROM financial_periods WHERE end_date < start_date;

-- 3) Pares de períodos sobrepostos do mesmo usuário (intervalo [início, fim))
SELECT a.user_id, a.id AS period_a, b.id AS period_b,
       a.start_date AS a_start, a.end_date AS a_end, b.start_date AS b_start, b.end_date AS b_end
FROM financial_periods a
JOIN financial_periods b ON a.user_id = b.user_id AND a.id < b.id
WHERE a.end_date >= a.start_date AND b.end_date >= b.start_date
  AND tsrange(a.start_date, a.end_date, '[)') && tsrange(b.start_date, b.end_date, '[)');

-- 4) Estado das constraints (depois da migração): as duas linhas devem existir
SELECT conname, condeferrable, condeferred FROM pg_constraint
WHERE conrelid = 'public.financial_periods'::regclass AND contype = 'x';
