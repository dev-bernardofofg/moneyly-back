import type {
  accounts,
  billPaymentOutflows,
  budgets,
  cardBillPayments,
  cardOpenBills,
  categories,
  cdiRates,
  companies,
  deviceRegistrations,
  financialPeriods,
  freeBalanceSnapshots,
  goalMilestones,
  goals,
  notifications,
  overtimeRecords,
  recurringTransactions,
  refreshTokens,
  transactions,
  transfers,
  userCategoryPreferences,
  users,
} from './schema';

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type CategoryBudget = typeof budgets.$inferSelect;
export type NewCategoryBudget = typeof budgets.$inferInsert;
export type Goal = typeof goals.$inferSelect;
export type NewGoal = typeof goals.$inferInsert;
export type GoalMilestone = typeof goalMilestones.$inferSelect;
export type NewGoalMilestone = typeof goalMilestones.$inferInsert;
export type UserCategoryPreference = typeof userCategoryPreferences.$inferSelect;
export type NewUserCategoryPreference = typeof userCategoryPreferences.$inferInsert;
export type RefreshToken = typeof refreshTokens.$inferSelect;
export type NewRefreshToken = typeof refreshTokens.$inferInsert;
export type RecurringTransaction = typeof recurringTransactions.$inferSelect;
export type NewRecurringTransaction = typeof recurringTransactions.$inferInsert;
export type FinancialPeriod = typeof financialPeriods.$inferSelect;
export type NewFinancialPeriod = typeof financialPeriods.$inferInsert;
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type DeviceRegistration = typeof deviceRegistrations.$inferSelect;
export type NewDeviceRegistration = typeof deviceRegistrations.$inferInsert;
export type Transfer = typeof transfers.$inferSelect;
export type NewTransfer = typeof transfers.$inferInsert;
export type CardBillPayment = typeof cardBillPayments.$inferSelect;
export type CardOpenBill = typeof cardOpenBills.$inferSelect;
export type NewBillPaymentOutflow = typeof billPaymentOutflows.$inferInsert;
export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
export type Company = typeof companies.$inferSelect;
export type NewCompany = typeof companies.$inferInsert;
export type NewCdiRate = typeof cdiRates.$inferInsert;
export type FreeBalanceSnapshot = typeof freeBalanceSnapshots.$inferSelect;
export type OvertimeRecord = typeof overtimeRecords.$inferSelect;
export type NewOvertimeRecord = typeof overtimeRecords.$inferInsert;
