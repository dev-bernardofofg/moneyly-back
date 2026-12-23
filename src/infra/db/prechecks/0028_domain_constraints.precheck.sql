-- Somente leitura. Rodar no banco de produção ANTES de aplicar a 0028 (e antes do validate).
-- Toda linha com contagem > 0 é dado que a constraint nova rejeitaria num UPDATE ou no VALIDATE.
-- Corrija ou apague essas linhas conscientemente; nada aqui altera dados.
SELECT 'transactions_amount_check' AS constraint_name, count(*) AS violations FROM transactions WHERE NOT (amount > 0)
UNION ALL SELECT 'transactions_type_check', count(*) FROM transactions WHERE type NOT IN ('income', 'expense')
UNION ALL SELECT 'transfers_amount_check', count(*) FROM transfers WHERE NOT (amount > 0)
UNION ALL SELECT 'transfers_distinct_accounts_check', count(*) FROM transfers WHERE from_account_id = to_account_id
UNION ALL SELECT 'bill_payment_outflows_amount_check', count(*) FROM bill_payment_outflows WHERE NOT (amount > 0)
UNION ALL SELECT 'accounts_type_check', count(*) FROM accounts WHERE type NOT IN ('checking', 'credit_card', 'savings')
UNION ALL SELECT 'accounts_closing_day_check', count(*) FROM accounts WHERE closing_day IS NOT NULL AND closing_day NOT BETWEEN 1 AND 31
UNION ALL SELECT 'accounts_due_day_check', count(*) FROM accounts WHERE due_day IS NOT NULL AND due_day NOT BETWEEN 1 AND 31
UNION ALL SELECT 'accounts_card_days_check', count(*) FROM accounts WHERE type = 'credit_card' AND (closing_day IS NULL OR due_day IS NULL)
UNION ALL SELECT 'recurring_transactions_amount_check', count(*) FROM recurring_transactions WHERE NOT (amount > 0)
UNION ALL SELECT 'recurring_transactions_type_check', count(*) FROM recurring_transactions WHERE type NOT IN ('income', 'expense')
UNION ALL SELECT 'recurring_transactions_frequency_check', count(*) FROM recurring_transactions WHERE frequency NOT IN ('daily', 'weekly', 'monthly', 'yearly')
UNION ALL SELECT 'recurring_transactions_day_of_month_check', count(*) FROM recurring_transactions WHERE day_of_month IS NOT NULL AND day_of_month NOT BETWEEN 1 AND 31
UNION ALL SELECT 'recurring_transactions_day_of_week_check', count(*) FROM recurring_transactions WHERE day_of_week IS NOT NULL AND day_of_week NOT BETWEEN 0 AND 6
UNION ALL SELECT 'users_financial_day_start_check', count(*) FROM users WHERE financial_day_start IS NOT NULL AND financial_day_start NOT BETWEEN 1 AND 31
UNION ALL SELECT 'users_financial_day_end_check', count(*) FROM users WHERE financial_day_end IS NOT NULL AND financial_day_end NOT BETWEEN 1 AND 31
UNION ALL SELECT 'overtime_records_month_year_check', count(*) FROM overtime_records WHERE NOT ((month = 0 AND year = 0) OR (month BETWEEN 1 AND 12 AND year >= 2000))
UNION ALL SELECT 'financial_periods_end_after_start_check', count(*) FROM financial_periods WHERE end_date < start_date
UNION ALL SELECT 'card_bill_payments_source_check', count(*) FROM card_bill_payments WHERE source NOT IN ('manual', 'import')
UNION ALL SELECT 'notifications_type_check', count(*) FROM notifications WHERE type NOT IN ('budget_alert', 'bill_reminder', 'goal_milestone', 'spending_alert', 'transaction_income', 'transaction_expense', 'check_in_reminder')
UNION ALL SELECT 'notifications_severity_check', count(*) FROM notifications WHERE severity NOT IN ('info', 'warning', 'danger')
-- Ponteiros sem FK até a 0028: órfãos aqui são só ignorados pelo FK NOT VALID; o VALIDATE os recusa.
UNION ALL SELECT 'transactions.recurring_transaction_id orphan', count(*) FROM transactions t WHERE t.recurring_transaction_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM recurring_transactions r WHERE r.id = t.recurring_transaction_id)
UNION ALL SELECT 'transactions.overtime_record_id orphan', count(*) FROM transactions t WHERE t.overtime_record_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM overtime_records o WHERE o.id = t.overtime_record_id)
UNION ALL SELECT 'overtime_records.transaction_id orphan', count(*) FROM overtime_records o WHERE o.transaction_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = o.transaction_id)
-- Unicidade que a 0028 NÃO cria (um índice único não aceita NOT VALID): duplicatas impedem o índice.
UNION ALL SELECT 'budgets (user_id, category_id) duplicated', count(*) FROM (SELECT 1 FROM budgets GROUP BY user_id, category_id HAVING count(*) > 1) d
UNION ALL SELECT 'user_category_preferences (user_id, category_id) duplicated', count(*) FROM (SELECT 1 FROM user_category_preferences GROUP BY user_id, category_id HAVING count(*) > 1) d;
