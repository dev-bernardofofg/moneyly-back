import { spMidnightPlusDays, spParts } from '@core/helpers/dates';
import type { Account } from '@infra/db/schema.types';

export const nextDay = (date: Date) => {
  const { year, month, day } = spParts(date);
  return spMidnightPlusDays(year, month, day, 1);
};

// Data até onde o dinheiro real é conhecido: sem cobertura, vale hoje.
export const checkingCoverage = (
  checking: Pick<Account, 'dataThrough' | 'openingBalanceDate'>[],
  today: Date
) => {
  const dates = checking.flatMap(({ dataThrough, openingBalanceDate }) =>
    [dataThrough, openingBalanceDate].flatMap((date) => (date ? [date.getTime()] : []))
  );
  return dates.length > 0 ? new Date(Math.max(...dates)) : today;
};

// Vencida conta até o extrato alcançar o vencimento: antes disso o dinheiro ainda está no saldo.
// Depois fica fora, porque o histórico pode não ter marcação de pagamento.
export const isStillDue = (due: Date, today: Date, coverage: Date) =>
  due.getTime() >= today.getTime() || due.getTime() > coverage.getTime();

// Saldo informado já contém o que aconteceu até a data dele, mesmo além do extrato importado.
export const predictedAfter = (
  account: Pick<Account, 'type' | 'dataThrough' | 'openingBalanceDate'> | undefined,
  today: Date
) => {
  // Sem cobertura, a ocorrência de hoje ainda não está no saldo: o limite exclusivo recua 1 ms.
  let covered = new Date(today.getTime() - 1);
  if (account?.dataThrough) covered = account.dataThrough;
  const opening = account?.type === 'checking' ? account.openingBalanceDate : null;
  return opening && opening.getTime() > covered.getTime() ? opening : covered;
};
