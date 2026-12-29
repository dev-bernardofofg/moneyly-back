-- Chave do título no extrato: reconhece o pagamento importado de uma recorrência. Nula nas linhas antigas
-- e nas cadastradas à mão. Reexecutável.
ALTER TABLE "recurring_transactions" ADD COLUMN IF NOT EXISTS "statement_key" text;
