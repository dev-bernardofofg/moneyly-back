ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "cdi_percent" integer;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cdi_rates" (
  "date" timestamp PRIMARY KEY NOT NULL,
  "rate" numeric(12, 8) NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
