-- Reverte 0032: só remove os índices, nenhum dado muda. Rodar à mão; o migrator não lê esta pasta.
-- Depois, apagar a linha 0032 de drizzle.__drizzle_migrations e voltar o código para antes da migração.
DROP INDEX IF EXISTS "accounts_user_id_idx";
DROP INDEX IF EXISTS "card_bill_payments_user_id_idx";
DROP INDEX IF EXISTS "card_open_bills_user_id_idx";
DROP INDEX IF EXISTS "companies_user_id_idx";
DROP INDEX IF EXISTS "goal_milestones_goal_id_idx";
DROP INDEX IF EXISTS "goals_user_id_idx";
DROP INDEX IF EXISTS "notifications_user_created_idx";
DROP INDEX IF EXISTS "notifications_user_unread_idx";
DROP INDEX IF EXISTS "notifications_period_id_idx";
DROP INDEX IF EXISTS "overtime_records_user_id_idx";
DROP INDEX IF EXISTS "overtime_records_company_id_idx";
DROP INDEX IF EXISTS "recurring_transactions_user_id_idx";
DROP INDEX IF EXISTS "recurring_transactions_active_next_execution_idx";
DROP INDEX IF EXISTS "refresh_tokens_user_id_idx";
DROP INDEX IF EXISTS "transactions_user_date_idx";
DROP INDEX IF EXISTS "transactions_period_id_idx";
DROP INDEX IF EXISTS "transactions_category_id_idx";
DROP INDEX IF EXISTS "transactions_recurring_transaction_id_idx";
DROP INDEX IF EXISTS "transactions_overtime_record_id_idx";
