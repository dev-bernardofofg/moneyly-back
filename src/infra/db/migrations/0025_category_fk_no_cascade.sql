DO $$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT conname FROM pg_constraint
    WHERE contype = 'f' AND conrelid = '"transactions"'::regclass AND confrelid = '"categories"'::regclass AND confdeltype <> 'a'
  LOOP
    EXECUTE format('ALTER TABLE "transactions" DROP CONSTRAINT %I', fk.conname);
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE contype = 'f' AND conrelid = '"transactions"'::regclass AND confrelid = '"categories"'::regclass
  ) THEN
    ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT conname FROM pg_constraint
    WHERE contype = 'f' AND conrelid = '"budgets"'::regclass AND confrelid = '"categories"'::regclass AND confdeltype <> 'a'
  LOOP
    EXECUTE format('ALTER TABLE "budgets" DROP CONSTRAINT %I', fk.conname);
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE contype = 'f' AND conrelid = '"budgets"'::regclass AND confrelid = '"categories"'::regclass
  ) THEN
    ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT conname FROM pg_constraint
    WHERE contype = 'f' AND conrelid = '"recurring_transactions"'::regclass AND confrelid = '"categories"'::regclass AND confdeltype <> 'a'
  LOOP
    EXECUTE format('ALTER TABLE "recurring_transactions" DROP CONSTRAINT %I', fk.conname);
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE contype = 'f' AND conrelid = '"recurring_transactions"'::regclass AND confrelid = '"categories"'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;
