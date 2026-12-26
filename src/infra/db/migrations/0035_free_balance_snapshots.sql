CREATE TABLE IF NOT EXISTS "free_balance_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"day" timestamp NOT NULL,
	"total" integer NOT NULL,
	"confidence" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "free_balance_snapshots_confidence_check" CHECK ("free_balance_snapshots"."confidence" in ('low', 'medium', 'high'))
);
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'free_balance_snapshots_user_id_users_id_fk' AND conrelid = 'public.free_balance_snapshots'::regclass
  ) THEN
    ALTER TABLE "free_balance_snapshots" ADD CONSTRAINT "free_balance_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "free_balance_snapshots_user_day_unique" ON "free_balance_snapshots" USING btree ("user_id","day");