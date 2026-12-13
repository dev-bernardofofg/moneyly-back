-- Reverte 0022: apaga os valores informados de fatura aberta. Rodar à mão; o migrator não lê esta pasta.
-- Depois, apagar a linha 0022 de drizzle.__drizzle_migrations e voltar o código para antes da migração.
DROP TABLE IF EXISTS "card_open_bills";
