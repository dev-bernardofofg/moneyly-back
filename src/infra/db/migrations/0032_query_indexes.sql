-- Índices para as consultas reais e para os FKs que sofrem cascata (OPS-07). Reexecutável.
-- O migrator roda tudo numa transação, então não há CONCURRENTLY: cada CREATE INDEX segura as escritas
-- da tabela enquanto constrói. As tabelas são pequenas; rode fora de horário de pico. Antes e depois,
-- compare os planos com src/infra/db/prechecks/0032_query_indexes.explain.sql.
CREATE INDEX IF NOT EXISTS "accounts_user_id_idx" ON "accounts" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "card_bill_payments_user_id_idx" ON "card_bill_payments" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "card_open_bills_user_id_idx" ON "card_open_bills" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "companies_user_id_idx" ON "companies" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "goal_milestones_goal_id_idx" ON "goal_milestones" USING btree ("goal_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "goals_user_id_idx" ON "goals" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_user_unread_idx" ON "notifications" USING btree ("user_id") WHERE not "notifications"."is_read";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_period_id_idx" ON "notifications" USING btree ("period_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "overtime_records_user_id_idx" ON "overtime_records" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "overtime_records_company_id_idx" ON "overtime_records" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recurring_transactions_user_id_idx" ON "recurring_transactions" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recurring_transactions_active_next_execution_idx" ON "recurring_transactions" USING btree ("is_active","next_execution");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "refresh_tokens_user_id_idx" ON "refresh_tokens" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_user_date_idx" ON "transactions" USING btree ("user_id","date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_period_id_idx" ON "transactions" USING btree ("period_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_category_id_idx" ON "transactions" USING btree ("category_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_recurring_transaction_id_idx" ON "transactions" USING btree ("recurring_transaction_id") WHERE "transactions"."recurring_transaction_id" is not null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transactions_overtime_record_id_idx" ON "transactions" USING btree ("overtime_record_id") WHERE "transactions"."overtime_record_id" is not null;