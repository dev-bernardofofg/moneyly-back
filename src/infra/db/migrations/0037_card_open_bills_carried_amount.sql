-- Parte do valor da fatura que veio da anterior: é devida nesta, mas já foi gasto naquela, então fica
-- fora do "Não detalhado". Padrão constante: linhas antigas ficam com zero, sem reescrita. Reexecutável.
ALTER TABLE "card_open_bills" ADD COLUMN IF NOT EXISTS "carried_amount" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
    ALTER TABLE "card_open_bills" ADD CONSTRAINT "card_open_bills_carried_amount_check" CHECK ("card_open_bills"."carried_amount" >= 0);
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
