import { PERCENT_BASE } from '../account-management.constants';
import type { SavingsYield, SavingsYieldInput } from '../account-management.types';

// O CDI do dia do saldo entra (>= since): o banco credita o rendimento de um dia no dia útil
// seguinte, então o saldo conferido ainda não tem o do próprio dia. As transferências desse dia,
// não (> since): o saldo conferido já as inclui.
export const estimateSavingsYield = ({
  openingBalance,
  since,
  cdiPercent,
  rates,
  legs,
}: SavingsYieldInput): SavingsYield => {
  const days = rates.filter((rate) => rate.date.getTime() >= since.getTime());
  const last = days.at(-1);
  if (!last) return { estimatedYield: 0, yieldThrough: null };

  let balance = openingBalance;
  let earned = 0;
  let previous = since.getTime();
  for (const day of days) {
    const arrived = legs.filter(
      (leg) => leg.date.getTime() > previous && leg.date.getTime() <= day.date.getTime()
    );
    for (const leg of arrived) balance += leg.type === 'income' ? leg.amount : -leg.amount;

    // O percentual multiplica a taxa diária, nunca a anual. Saldo negativo não rende.
    const dayYield = (Math.max(balance, 0) * (day.rate / PERCENT_BASE) * cdiPercent) / PERCENT_BASE;
    balance += dayYield;
    earned += dayYield;
    previous = day.date.getTime();
  }

  return { estimatedYield: Math.round(earned), yieldThrough: last.date };
};
