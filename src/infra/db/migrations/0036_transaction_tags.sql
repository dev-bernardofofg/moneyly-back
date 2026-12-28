-- Tags do lançamento e a marca de título escrito pela pessoa (tabela nova de Transações). As duas
-- colunas têm padrão constante: linhas antigas ficam sem tags e com o título do extrato, sem reescrita.
-- Reexecutável.
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "tags" text[] DEFAULT '{}' NOT NULL;
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "title_edited" boolean DEFAULT false NOT NULL;
