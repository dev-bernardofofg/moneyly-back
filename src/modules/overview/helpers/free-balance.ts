import type {
  ForecastConfidence,
  FreeBalanceConfidenceInput,
  FreeBalanceInput,
} from '../overview.types';

const roundMoney = (value: number) => Math.round(value);

export const calculateFreeBalance = (input: FreeBalanceInput): number =>
  roundMoney(input.accountsBalance + input.otherIncome - input.recurringExpense - input.cardBills);

export const getFreeBalanceConfidence = (input: FreeBalanceConfidenceInput): ForecastConfidence => {
  if (!input.hasSalary) return 'low';
  if (input.accounts.length === 0 || input.accounts.some((a) => !a.hasOpeningBalance)) return 'low';
  if (input.accounts.some((a) => a.freshness !== 'fresh')) return 'medium';
  return 'high';
};

export const toMoney = roundMoney;
