// Janela das datas de negócio vindas do cliente: cada mês sem período gravado até a data vira um
// período novo numa só escrita, então uma data como 1000-01-01 criaria milhares de linhas.
export const BUSINESS_DATE_MAX_PAST_YEARS = 10;
export const BUSINESS_DATE_MAX_FUTURE_YEARS = 5;
export const BUSINESS_DATE_WINDOW_MESSAGE = `A data deve estar entre ${BUSINESS_DATE_MAX_PAST_YEARS} anos atrás e ${BUSINESS_DATE_MAX_FUTURE_YEARS} anos à frente.`;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const SAO_PAULO_TIMEZONE = 'America/Sao_Paulo';
