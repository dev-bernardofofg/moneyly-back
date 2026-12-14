// Valor informado é o total do dia do informe: só vale quando passa do que o app já conhece.
export const resolveBillAmount = (known: number, informed: number | null) => {
  if (informed !== null && informed > known) return { amount: informed, informedUsed: true };
  return { amount: known, informedUsed: false };
};
