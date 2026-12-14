CREATE TABLE IF NOT EXISTS "card_open_bills" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "accounts"("id"),
  "due_date" timestamp NOT NULL,
  "amount" integer NOT NULL,
  "informed_at" timestamp NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "card_open_bills_amount_check" CHECK ("amount" >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "card_open_bills_account_due_unique" ON "card_open_bills" ("account_id", "due_date");
