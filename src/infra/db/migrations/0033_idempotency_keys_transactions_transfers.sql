-- Chave de idempotência por envio (BLOG-27): coluna nula e única por (usuário, chave). Linhas antigas
-- ficam com NULL, e NULL nunca colide num unique, então a constraint não falha por dado existente.
-- Quem não manda a chave grava como antes. O índice único é construído com a tabela travada para
-- escrita; transactions é a maior tabela, rode fora de horário de pico. Reexecutável.
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "idempotency_key" text;
--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN IF NOT EXISTS "idempotency_key" text;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_user_idempotency_key_unique' AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_idempotency_key_unique" UNIQUE("user_id","idempotency_key");
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transfers_user_idempotency_key_unique' AND conrelid = 'public.transfers'::regclass
  ) THEN
    ALTER TABLE "transfers" ADD CONSTRAINT "transfers_user_idempotency_key_unique" UNIQUE("user_id","idempotency_key");
  END IF;
END $$;
