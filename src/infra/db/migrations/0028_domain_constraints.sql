-- Constraints de domínio criadas NOT VALID: valem para escritas novas e não varrem nem falham
-- por dado antigo. A validação das linhas existentes é manual (src/infra/db/prechecks/0028_*).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'overtime_records_transaction_id_transactions_id_fk' AND conrelid = 'public.overtime_records'::regclass
  ) THEN
    ALTER TABLE "overtime_records" ADD CONSTRAINT "overtime_records_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_overtime_record_id_overtime_records_id_fk' AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE "transactions" ADD CONSTRAINT "transactions_overtime_record_id_overtime_records_id_fk" FOREIGN KEY ("overtime_record_id") REFERENCES "public"."overtime_records"("id") ON DELETE set null ON UPDATE no action NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_recurring_fk' AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurring_fk" FOREIGN KEY ("recurring_transaction_id") REFERENCES "public"."recurring_transactions"("id") ON DELETE set null ON UPDATE no action NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_type_check' AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE "accounts" ADD CONSTRAINT "accounts_type_check" CHECK ("accounts"."type" in ('checking', 'credit_card', 'savings')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_closing_day_check' AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE "accounts" ADD CONSTRAINT "accounts_closing_day_check" CHECK ("accounts"."closing_day" is null or "accounts"."closing_day" between 1 and 31) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_due_day_check' AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE "accounts" ADD CONSTRAINT "accounts_due_day_check" CHECK ("accounts"."due_day" is null or "accounts"."due_day" between 1 and 31) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_card_days_check' AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE "accounts" ADD CONSTRAINT "accounts_card_days_check" CHECK ("accounts"."type" <> 'credit_card' or ("accounts"."closing_day" is not null and "accounts"."due_day" is not null)) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bill_payment_outflows_amount_check' AND conrelid = 'public.bill_payment_outflows'::regclass
  ) THEN
    ALTER TABLE "bill_payment_outflows" ADD CONSTRAINT "bill_payment_outflows_amount_check" CHECK ("bill_payment_outflows"."amount" > 0) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'card_bill_payments_source_check' AND conrelid = 'public.card_bill_payments'::regclass
  ) THEN
    ALTER TABLE "card_bill_payments" ADD CONSTRAINT "card_bill_payments_source_check" CHECK ("card_bill_payments"."source" in ('manual', 'import')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'financial_periods_end_after_start_check' AND conrelid = 'public.financial_periods'::regclass
  ) THEN
    ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_end_after_start_check" CHECK ("financial_periods"."end_date" >= "financial_periods"."start_date") NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'notifications_type_check' AND conrelid = 'public.notifications'::regclass
  ) THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('budget_alert', 'bill_reminder', 'goal_milestone', 'spending_alert', 'transaction_income', 'transaction_expense', 'check_in_reminder')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'notifications_severity_check' AND conrelid = 'public.notifications'::regclass
  ) THEN
    ALTER TABLE "notifications" ADD CONSTRAINT "notifications_severity_check" CHECK ("notifications"."severity" in ('info', 'warning', 'danger')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'overtime_records_month_year_check' AND conrelid = 'public.overtime_records'::regclass
  ) THEN
    ALTER TABLE "overtime_records" ADD CONSTRAINT "overtime_records_month_year_check" CHECK (("overtime_records"."month" = 0 and "overtime_records"."year" = 0) or ("overtime_records"."month" between 1 and 12 and "overtime_records"."year" >= 2000)) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_transactions_amount_check' AND conrelid = 'public.recurring_transactions'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_amount_check" CHECK ("recurring_transactions"."amount" > 0) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_transactions_type_check' AND conrelid = 'public.recurring_transactions'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_type_check" CHECK ("recurring_transactions"."type" in ('income', 'expense')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_transactions_frequency_check' AND conrelid = 'public.recurring_transactions'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_frequency_check" CHECK ("recurring_transactions"."frequency" in ('daily', 'weekly', 'monthly', 'yearly')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_transactions_day_of_month_check' AND conrelid = 'public.recurring_transactions'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_day_of_month_check" CHECK ("recurring_transactions"."day_of_month" is null or "recurring_transactions"."day_of_month" between 1 and 31) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recurring_transactions_day_of_week_check' AND conrelid = 'public.recurring_transactions'::regclass
  ) THEN
    ALTER TABLE "recurring_transactions" ADD CONSTRAINT "recurring_transactions_day_of_week_check" CHECK ("recurring_transactions"."day_of_week" is null or "recurring_transactions"."day_of_week" between 0 and 6) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_amount_check' AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE "transactions" ADD CONSTRAINT "transactions_amount_check" CHECK ("transactions"."amount" > 0) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_type_check' AND conrelid = 'public.transactions'::regclass
  ) THEN
    ALTER TABLE "transactions" ADD CONSTRAINT "transactions_type_check" CHECK ("transactions"."type" in ('income', 'expense')) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transfers_amount_check' AND conrelid = 'public.transfers'::regclass
  ) THEN
    ALTER TABLE "transfers" ADD CONSTRAINT "transfers_amount_check" CHECK ("transfers"."amount" > 0) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transfers_distinct_accounts_check' AND conrelid = 'public.transfers'::regclass
  ) THEN
    ALTER TABLE "transfers" ADD CONSTRAINT "transfers_distinct_accounts_check" CHECK ("transfers"."from_account_id" <> "transfers"."to_account_id") NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_financial_day_start_check' AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_financial_day_start_check" CHECK ("users"."financial_day_start" is null or "users"."financial_day_start" between 1 and 31) NOT VALID;
  END IF;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_financial_day_end_check' AND conrelid = 'public.users'::regclass
  ) THEN
    ALTER TABLE "users" ADD CONSTRAINT "users_financial_day_end_check" CHECK ("users"."financial_day_end" is null or "users"."financial_day_end" between 1 and 31) NOT VALID;
  END IF;
END $$;
