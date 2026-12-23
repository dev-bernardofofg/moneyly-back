// Teto de qualquer valor em centavos aceito pela API (R$ 9.999.999,99). O front espelha este
// valor em src/schemas/form-limits.constant.ts; mudar aqui exige mudar lá.
export const MAX_AMOUNT_CENTS = 999999999;

export const MAX_AMOUNT_MESSAGE = 'O valor não pode ser maior que R$ 9.999.999,99.';
