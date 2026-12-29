// Salário pode cair alguns dias antes ou depois do dia cadastrado (fim de semana, feriado).
export const SALARY_MATCH_DAYS = 7;
// Entrada abaixo dessa fração do salário cadastrado não é sugerida como salário.
export const SALARY_MIN_SHARE = 0.5;

// Pagamento com valor mais distante que essa fração da recorrência não é ligado a ela.
export const PAYMENT_AMOUNT_TOLERANCE = 0.3;
// Alcance da busca por ocorrências já pagas, contado para trás da saída mais antiga.
export const PAYMENT_LOOKBACK_DAYS = 45;

export const ISO_DATE_LENGTH = 10;

// Financiamento imobiliário, o parcelamento mais longo comum no Brasil, vai até 420 meses (35 anos).
export const MAX_TOTAL_INSTALLMENTS = 420;

export const MAX_SUGGESTION_BATCH = 50;
export const MAX_SUGGESTION_KEY_LENGTH = 200;
