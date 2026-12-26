import type { z } from 'zod';
import type { AuthRequest } from '@modules/auth';
import type { FORECAST_CONFIDENCES } from '@infra/db/schema.constants';
import type {
  Account,
  CardBillPayment,
  Category,
  RecurringTransaction,
  Transaction,
} from '@infra/db/schema.types';
import type { AccountFreshness } from '@modules/account';
import type {
  CategoryChartData,
  IAccountCut,
  InstallmentLine,
  InstallmentSeriesKey,
  PeriodCategoryTotal,
  ProjectedInstallment,
  TransactionStats,
  TransactionWithCategory,
} from '@modules/transaction';
import type {
  getAvailablePeriodsQuerySchema,
  getDashboardOverviewQuerySchema,
} from './schemas/overview.schema';

export interface BudgetProgress {
  categoryId: string;
  categoryName: string;
  limit: number;
  spent: number;
  remaining: number;
  percentage: number;
  status: 'safe' | 'warning' | 'danger';
}

export interface GoalProgress {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  percentage: number;
  daysRemaining: number;
  status: 'on_track' | 'behind' | 'completed';
}

export interface SystemAlert {
  type: 'budget_warning' | 'goal_deadline' | 'high_expense' | 'info';
  severity: 'low' | 'medium' | 'high';
  title: string;
  message: string;
  actionable?: boolean;
  relatedId?: string;
}

export interface OverviewResponse {
  stats: TransactionStats;
  period: {
    startDate: Date;
    endDate: Date;
    label: string;
  };
  budgetProgress: BudgetProgress[];
  goalsProgress: GoalProgress[];
  categoryExpenses: CategoryChartData[];
  alerts: SystemAlert[];
}

export interface ChartCalculationParams {
  transactions: TransactionWithCategory[];
  categories: Category[];
}

export type GetDashboardOverviewQuery = z.infer<typeof getDashboardOverviewQuerySchema>;
export type DashboardOverviewRequest = AuthRequest & { query: GetDashboardOverviewQuery };
export type GetAvailablePeriodsQuery = z.infer<typeof getAvailablePeriodsQuerySchema>;

// Vem de req.query: o Express não garante a presença do campo.
export interface PeriodIdQuery {
  periodId?: string;
}

export interface AvailablePeriod {
  id: string;
  startDate: Date;
  endDate: Date;
  label: string;
  transactionCount: number;
}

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

export type CompareSignal = 'up' | 'down' | 'stable';

export interface InsightCategory {
  categoryId: string;
  name: string;
  amount: number;
  averageAmount: number | null;
  deltaPct: number | null;
  signal: CompareSignal;
}

export interface DashboardSubscriptionsPreview {
  count: number;
  topMonthlyCost: number | null;
  topTitle: string | null;
}

export interface DashboardComparisonPreview {
  signal: CompareSignal;
  deltaPct: number | null;
  topHighlight: string | null;
}

export interface DashboardPreviews {
  subscriptions: DashboardSubscriptionsPreview;
  comparison: DashboardComparisonPreview;
}

export type ForecastConfidence = (typeof FORECAST_CONFIDENCES)[number];

export interface IFreeBalanceSnapshotInput {
  userId: string;
  day: Date;
  total: number;
  confidence: ForecastConfidence;
}

export interface FreeBalanceInput {
  accountsBalance: number;
  otherIncome: number;
  recurringExpense: number;
  cardBills: number;
}

export interface ConfidenceAccount {
  freshness: AccountFreshness;
  hasOpeningBalance: boolean;
}

export interface FreeBalanceConfidenceInput {
  accounts: ConfidenceAccount[];
  hasSalary: boolean;
}

export interface NextPayment {
  date: string;
  salary: number;
  overtime: number;
  total: number;
}

export interface BillAmount {
  accountId: string;
  due: Date;
  amount: number;
}

export interface OpenBillCandidate {
  due: Date;
  paid: boolean;
  total: number;
}

export interface PaidBillKey {
  accountId: string;
  dueDate: Date;
}

export type CardBillsMode = 'open' | 'period';

export interface LastPaidBill {
  dueDate: Date;
  total: number;
  payment: Pick<CardBillPayment, 'paidAt' | 'source'>;
}

export interface PredictedBillAmount extends BillAmount {
  date: Date;
  // Até onde o cartão já tem dinheiro real: cobrança de antes disso está no extrato.
  covered: Date;
}

export interface InformedBill extends BillAmount {
  informedAt: Date;
}

export interface AppliedInformedBills {
  bills: BillAmount[];
  informedUsed: InformedBill[];
}

export interface InformedBillsSummary {
  amount: number;
  informedAt: string;
}

export interface CardBillCategory {
  categoryId: string;
  name: string;
  amount: number;
}

// Pelo fechamento do cartão, não pelo pagamento: fatura fechada e não paga continua `closed`.
export type CardBillHistoryStatus = 'closed' | 'open' | 'projected';

export interface CardBillHistoryBill {
  dueDate: Date;
  status: CardBillHistoryStatus;
  total: number;
  installments: number;
  other: number;
  informed: number | null;
  payment: LastPaidBill['payment'] | null;
}

export interface InstallmentCell {
  number: number;
  dueDate: Date;
  projected: boolean;
}

export interface InstallmentItem {
  title: string;
  amount: number;
  count: number;
  remaining: number;
  installments: InstallmentCell[];
}

export interface InstallmentSeriesCell extends InstallmentSeriesKey {
  number: number;
  due: Date;
  projected: boolean;
}

export interface CardBillHistory {
  accountId: string;
  bills: CardBillHistoryBill[];
  installmentItems: InstallmentItem[];
}

export interface DueRange {
  first: Date | null;
  last: Date | null;
}

export interface CardBillHistoryQuery {
  accountId: string;
}

// Tudo já filtrado para um cartão só.
export interface HistoryBillsInput {
  dues: Date[];
  openDue: Date;
  known: BillAmount[];
  posted: InstallmentLine[];
  projected: ProjectedInstallment[];
  informed: InformedBill[];
  payments: CardBillPayment[];
}

export type CardBillProjection = Pick<
  ProjectedInstallment,
  'categoryId' | 'categoryName' | 'amount'
>;

export interface CardBillAmounts {
  total: number;
  projected: number;
  informed: InformedBillsSummary | null;
  categories: CardBillCategory[];
}

export type FreeBalanceEventKind = 'income' | 'recurring_expense' | 'card_bill';

export interface IFreeBalanceEvent {
  date: string;
  kind: FreeBalanceEventKind;
  name: string;
  amount: number;
  accountId: string | null;
}

export interface ICountedEntry {
  type: 'income' | 'expense';
  amount: number;
  date: Date;
  name: string;
  accountId: string | null;
}

// Os dois extremos entram na busca.
export interface IDayWindow {
  from: Date;
  to: Date;
}

export interface IPreviousBalance {
  date: string;
  total: number;
  confidence: ForecastConfidence;
}

export interface FreeBalance {
  total: number;
  until: string;
  confidence: ForecastConfidence;
  components: FreeBalanceInput;
  nextPayment: NextPayment | null;
  committedAfter: number;
  informedBills: InformedBillsSummary | null;
  events: IFreeBalanceEvent[];
  previous: IPreviousBalance | null;
}

export interface SalaryPayment {
  date: Date;
  recurrence: { amount: number };
}

export interface RecentTransactionItem {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  category: string;
  description: string;
}

export interface CategoryChartItem {
  name: string;
  income: number;
  expense: number;
}

export interface ChartCategory {
  id: string;
  name: string;
}

export interface PeriodChartData {
  data: CategoryChartItem[];
  categories: ChartCategory[];
}

export interface PeriodFlow {
  income: number;
  expense: number;
}

export interface InsightPeriod {
  id: string;
  startDate: Date;
  endDate: Date;
  label: string;
}

export interface BuildPeriodInsightsInput {
  /** Do mais antigo ao mais novo; o selecionado é o último. */
  periods: InsightPeriod[];
  selectedId: string;
  totals: PeriodCategoryTotal[];
  /** Contas recorrentes ainda previstas no período selecionado. */
  upcomingExpense: number;
  isOpen: boolean;
}

export interface CategoryPeriodAccumulator {
  name: string;
  amount: number;
  previousTotal: number;
}

export interface IInsightsOptions {
  skipSamePoint?: boolean;
}

export interface ISamePointCutsInput {
  start: Date;
  // Exclusivo, como o `endDate` do período.
  end: Date;
  previousStart: Date;
  today: Date;
  accounts: Pick<Account, 'id' | 'dataThrough'>[];
}

export interface ISamePointCuts {
  // O corte mais recente entre as contas.
  through: Date;
  current: IAccountCut[];
  previous: IAccountCut[];
}

export interface ISamePoint {
  through: string;
  incomeDeltaPct: number | null;
  expenseDeltaPct: number | null;
}

export interface PeriodOccurrence {
  recurringTransactionId: string;
  title: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  categoryId: string;
}

export type LinkedTransaction = Pick<Transaction, 'recurringTransactionId' | 'date'>;

export type OccurrenceRecurrence = Pick<
  RecurringTransaction,
  'id' | 'dayOfMonth' | 'nextExecution' | 'frequency'
>;
