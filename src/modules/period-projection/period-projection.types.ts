export interface BalanceAccount {
  id: string;
  type: 'checking' | 'credit_card' | 'savings';
  openingBalance: number;
  openingBalanceDate: Date | null;
}

export interface CarryOverFlow {
  accountId: string;
  type: 'income' | 'expense';
  amount: number;
  date: Date;
}

export interface PeriodOccurrence {
  recurringTransactionId: string;
  title: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  categoryId: string;
}
