ALTER TABLE "financial_periods" ADD COLUMN IF NOT EXISTS "expected_end" timestamp;--> statement-breakpoint
ALTER TABLE "financial_periods" ADD COLUMN IF NOT EXISTS "previous_expected_end" timestamp;
