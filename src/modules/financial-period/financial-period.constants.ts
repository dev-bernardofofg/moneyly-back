export const SAO_PAULO_TIMEZONE = 'America/Sao_Paulo';

export const DEFAULT_FINANCIAL_DAY_START = 1;

export const DEFAULT_FINANCIAL_DAY_END = 31;

export const DEFAULT_NEXT_PERIODS = 3;

// Teto da pré-criação: cada volta trava a linha do tempo e grava. Além disso o período nasce sob demanda.
export const MAX_NEXT_PERIODS = 12;

// Com dias como 1 e 30, datas depois do fim ainda eram gravadas no período até o próximo início.
export const LEGACY_BOUNDARY_SCAN_DAYS = 62;
