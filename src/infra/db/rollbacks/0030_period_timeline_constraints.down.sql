-- Reverte 0030: só remove as constraints de exclusão, nenhum dado muda. Rodar à mão; o migrator não lê esta pasta.
-- A extensão btree_gist fica instalada. Depois, apagar a linha 0030 de drizzle.__drizzle_migrations
-- e voltar o código para antes da migração.
ALTER TABLE "financial_periods" DROP CONSTRAINT IF EXISTS "financial_periods_no_overlap_excl";
ALTER TABLE "financial_periods" DROP CONSTRAINT IF EXISTS "financial_periods_one_open_excl";
