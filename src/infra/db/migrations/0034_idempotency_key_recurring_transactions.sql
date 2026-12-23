-- Chave de idempotência por envio na criação de recorrência e na conversão de assinatura (BCON-02):
-- coluna nula e única por (usuário, chave). Linhas antigas ficam com NULL, e NULL nunca colide num
-- unique, então a constraint não falha por dado existente. Quem não manda a chave grava como antes.
-- Reexecutável.
ALTER TABLE "recurring_transactions" ADD COLUMN IF NOT EXISTS "idempotency_key" text;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_transactions_user_idempotency_key_unique' AND conrelid = 'public.recurring_transactions'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_user_idempotency_key_unique" UNIQUE("user_id","idempotency_key");
  END IF;
END $$;
