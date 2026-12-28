import type { z } from 'zod';
import type { AuthRequest } from '@modules/auth';
import type { FORECAST_CONFIDENCES } from '@infra/db/schema.constants';
import type { Account, CardBillPayment, Category, FinancialPeriod } from '@infra/db/schema.types';
import type {
  AccountFreshness,
  BillAmount,
  InformedBill,
  InformedBillsSummary,
} from '@modules/account';
import type { PeriodRange } from '@modules/financial-period';
import type {
  CardUnpostedRow,
  CategoryChartData,
  IAccountCut,
  InstallmentLine,
  IBillCategoryTotal,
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
  projected: number;
  categories: CardBillCategory[];
}

export interface InstallmentCell {
  number: number;
  dueDate: Date;
  projected: boolean;
  amount: number;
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
  categoryTotals: IBillCategoryTotal[];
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
  title: string;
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

export interface IPeriodStatus {
  comparable: boolean;
  dataThrough: Date | null;
  isOpen: boolean;
}

export interface InsightPeriod extends IPeriodStatus {
  id: string;
  startDate: Date;
  endDate: Date;
  label: string;
}

export interface BuildPeriodInsightsInput {
  /** Janela exibida, do mais antigo ao mais novo. */
  periods: InsightPeriod[];
  // Períodos da média, já escolhidos: podem estar fora da janela.
  averageIds: string[];
  selectedId: string;
  totals: PeriodCategoryTotal[];
  // Parte sem lançamento das faturas, fora de `totals`.
  unposted: PeriodCategoryTotal[];
  /** Contas recorrentes ainda previstas no período selecionado. */
  upcomingExpense: number;
  isOpen: boolean;
}

export interface IHistoryCategory {
  categoryId: string;
  name: string;
  amount: number;
  unposted: number;
  count: number;
}

export interface CategoryPeriodAccumulator {
  name: string;
  amount: number;
  previousTotal: number;
}

export interface IInsightsOptions {
  skipSamePoint?: boolean;
}

export interface IPeriodStatusInput {
  userId: string;
  periods: FinancialPeriod[];
  // O mais antigo com movimento: o único que pode ter começado pela metade.
  oldest?: FinancialPeriod;
  accounts: IStatementAccount[];
}

export interface IInsightPeriodsInput {
  userId: string;
  period: FinancialPeriod;
  current: FinancialPeriod;
}

export interface IInsightPeriods {
  // Janela exibida.
  periods: InsightPeriod[];
  averageIds: string[];
  // Janela mais média: o que a soma por categoria busca.
  fetchedIds: string[];
  unposted: Map<string, CardUnpostedRow[]>;
  accounts: Account[];
  // Só quando vale para a média.
  previous?: FinancialPeriod;
  isOpen: boolean;
}

export interface ISamePointRequest {
  userId: string;
  period: FinancialPeriod;
  previous?: FinancialPeriod;
  accounts: ISamePointAccount[];
}

export interface ISamePointCutsInput {
  start: Date;
  // Exclusivo, como o `endDate` do período.
  end: Date;
  previousStart: Date;
  previousEnd: Date;
  today: Date;
  accounts: ISamePointAccount[];
}

export type ISamePointAccount = Pick<
  Account,
  'id' | 'type' | 'closingDay' | 'dueDay' | 'dataThrough'
>;

export type IStatementAccount = Pick<
  Account,
  'id' | 'type' | 'isActive' | 'closingDay' | 'dueDay' | 'dataThrough' | 'lastImportDueDate'
>;

export interface ILateStatementInput {
  period: PeriodRange;
  accounts: IStatementAccount[];
  usedAccountIds: Set<string>;
}

export interface ISamePointRangesInput {
  account: ISamePointAccount;
  period: PeriodRange;
  previous: PeriodRange;
}

// Trecho de cada lado que conta para a conta: o próprio período ou o ciclo da fatura.
export interface ISamePointRanges {
  current: PeriodRange;
  previous: PeriodRange;
}

export interface ISamePointCoverage {
  // Início do período pedido: uma comparação que para antes dele não é exibida.
  start: Date;
  // Até que dia cada conta é comparada; conta fora da comparação não aparece.
  throughByAccount: Map<string, Date>;
}

export interface ISamePointCuts extends ISamePointCoverage {
  current: IAccountCut[];
  previous: IAccountCut[];
}

export interface ISamePoint {
  through: string;
  incomeDeltaPct: number | null;
  expenseDeltaPct: number | null;
}

// Hoje e até onde o extrato da conta corrente alcança.
export interface CashCalendar {
  today: Date;
  coverage: Date;
}

export interface IPlace {
  name: string;
  amount: number;
  count: number;
}

export interface IInsightPlacesQuery {
  periodId: string;
  categoryId: string;
}

export interface IMoneyFlowAccount {
  accountId: string;
  name: string;
  type: 'checking' | 'savings';
  isActive: boolean;
}

export interface IMoneyFlowCategory {
  accountId: string;
  categoryId: string;
  name: string;
  amount: number;
  count: number;
}

export interface IMoneyFlowTransfer {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  count: number;
}

export interface IIdentifiedBill {
  card: Account;
  dueDate: Date | null;
}

export interface IMoneyFlowBillPayment {
  accountId: string;
  date: Date;
  amount: number;
  cardId: string | null;
  cardName: string | null;
  dueDate: Date | null;
}

export interface IMoneyFlow {
  periodId: string;
  accounts: IMoneyFlowAccount[];
  income: IMoneyFlowCategory[];
  expenses: IMoneyFlowCategory[];
  transfers: IMoneyFlowTransfer[];
  billPayments: IMoneyFlowBillPayment[];
}
