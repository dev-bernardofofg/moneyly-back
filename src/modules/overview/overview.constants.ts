export const HISTORY_SIZE = 6;

export const PARTIAL_START_DAYS = 7;
export const LATE_STATEMENT_DAYS = 3;
export const AVERAGE_SIZE = 5;

// Faturas lidas antes do período: o pagamento quita a fechada mais próxima da data dele.
export const MONEY_FLOW_BILL_MONTHS_BACK = 2;

export const OPEN_BILL_LOOKAHEAD = 12;

export const MONTHS_PER_YEAR = 12;
export const HISTORY_BILLS_BACK = 12;
export const HISTORY_BILLS_AHEAD = 12;

// Aberto, o que contém hoje e o anterior: no dia do fechamento o aberto só começa amanhã.
export const PREVIOUS_BALANCE_PERIODS = 3;

// Dia sem registro (cron que falhou) usa o de até tantos dias antes.
export const SNAPSHOT_TOLERANCE_DAYS = 3;

export const PLACES_LIMIT = 5;
