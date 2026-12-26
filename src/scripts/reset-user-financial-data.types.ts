export interface ResetCounts {
  transactions: number;
  transfers: number;
  billPayments: number;
  openBills: number;
  billPaymentOutflows: number;
  recurringTransactions: number;
  categories: number;
  budgets: number;
  overtimeLinks: number;
  accounts: number;
  balanceSnapshots: number;
}

export interface ResetOptions {
  confirm: boolean;
}

export interface CountRow {
  n: number;
}
