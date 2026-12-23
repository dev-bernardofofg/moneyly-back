-- O banco passa a garantir a linha do tempo dos períodos: um aberto por usuário e nenhum intervalo
-- sobreposto. As duas são constraints de exclusão DEFERRABLE INITIALLY DEFERRED: o código estende,
-- recorta e apaga períodos em vários comandos da mesma transação (extend-overdue, reshape-timeline)
-- e só o estado final precisa ser válido. Um índice único parcial recusaria o passo intermediário.
-- Com dado que já viola, a constraint não nasce: a migration avisa e segue, fica registrada como
-- aplicada, e a constraint sai ao rodar este arquivo de novo depois da correção manual
-- (src/infra/db/prechecks/0030_*). Não há limpeza automática: mexer em período move lançamentos.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'financial_periods_one_open_excl' AND conrelid = 'public.financial_periods'::regclass
  ) THEN
    NULL;
  ELSIF EXISTS (
    SELECT 1 FROM "financial_periods" WHERE "expected_end" IS NOT NULL GROUP BY "user_id" HAVING count(*) > 1
  ) THEN
    RAISE WARNING 'financial_periods_one_open_excl NÃO criada: há usuário com mais de um período aberto. Corrija e rode este arquivo de novo.';
  ELSE
    ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_one_open_excl" EXCLUDE USING btree ("user_id" WITH =) WHERE ("expected_end" IS NOT NULL) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'financial_periods_no_overlap_excl' AND conrelid = 'public.financial_periods'::regclass
  ) THEN
    NULL;
  ELSIF EXISTS (SELECT 1 FROM "financial_periods" WHERE "end_date" < "start_date") THEN
    RAISE WARNING 'financial_periods_no_overlap_excl NÃO criada: há período com fim antes do início. Corrija e rode este arquivo de novo.';
  ELSIF EXISTS (
    SELECT 1 FROM "financial_periods" a JOIN "financial_periods" b
      ON a."user_id" = b."user_id" AND a."id" < b."id"
      AND tsrange(a."start_date", a."end_date", '[)') && tsrange(b."start_date", b."end_date", '[)')
  ) THEN
    RAISE WARNING 'financial_periods_no_overlap_excl NÃO criada: há períodos sobrepostos. Corrija e rode este arquivo de novo.';
  ELSE
    ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_no_overlap_excl" EXCLUDE USING gist ("user_id" WITH =, tsrange("start_date", "end_date", '[)') WITH &&) DEFERRABLE INITIALLY DEFERRED;
  END IF;
END $$;
