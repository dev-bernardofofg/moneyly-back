import type { z } from 'zod';
import type {
  CardOpenBill,
  FinancialPeriod as StoredFinancialPeriod,
  RecurringTransaction,
  Transaction,
} from '@infra/db/schema.types';
import type { confirmImportSchema } from './schemas/transaction-import.schema';

export type TransactionType = 'income' | 'expense';
export type TransactionSort = 'date' | 'amount';

// `before` é exclusivo e vale só para as linhas da conta.
export interface IAccountCut {
  accountId: string;
  before: Date;
}

export type FlowItem = Pick<Transaction, 'type' | 'accountId' | 'amount'>;

export interface FlowTotals {
  income: number;
  expense: number;
}

export interface CategoryRef {
  id: string;
  name: string;
}

export type CategorizedFlowItem = FlowItem & { category: CategoryRef };

// Parte da fatura que fecha no período e ainda não tem compra lançada.
export interface CardUnpostedRow {
  accountId: string;
  type: 'expense';
  amount: number;
  category: CategoryRef;
}

export type UnpostedPeriod = Pick<StoredFinancialPeriod, 'id' | 'startDate' | 'endDate'> &
  Partial<Pick<StoredFinancialPeriod, 'expectedEnd' | 'isActive'>>;

export interface CardBillClosing {
  periodId: string;
  accountId: string;
  due: Date;
}

export type UnpostedProjection = Pick<
  ProjectedInstallment,
  'categoryId' | 'categoryName' | 'amount'
>;

export type UnpostedInformed = Pick<CardOpenBill, 'amount' | 'carriedAmount'>;

export type UnpostedFilters = Pick<TransactionFilters, 'accountId' | 'category'>;

export type TransactionWithCategory = Omit<
  Transaction,
  'categoryId' | 'userId' | 'externalId' | 'billDueDate' | 'idempotencyKey' | 'tags' | 'titleEdited'
> & {
  category: CategoryRef;
};

export interface ITransactionListRow
  extends
    TransactionWithCategory,
    Pick<Transaction, 'externalId' | 'titleEdited' | 'billDueDate' | 'tags'> {}

export type PaymentMethod = 'pix' | 'debit' | 'boleto' | 'refund';

export interface IInstallment {
  number: number;
  total: number;
}

export interface ITransactionListItem extends Omit<
  ITransactionListRow,
  'externalId' | 'titleEdited'
> {
  displayTitle: string;
  paymentMethod: PaymentMethod | null;
  installment: IInstallment | null;
}

export type TransactionWithCategoryName = TransactionWithCategory;

export type ConfirmImportInput = z.infer<typeof confirmImportSchema>;
export type ConfirmImportItem = ConfirmImportInput['items'][number];

export interface UpdateTransactionData {
  type?: TransactionType;
  title?: string;
  amount?: number;
  categoryId?: string;
  description?: string | null;
  date?: Date;
  periodId?: string;
  accountId?: string;
  // Calculado pelo use case junto com o período; o cliente não envia.
  billDueDate?: Date | null;
  // null desfaz o vínculo com a recorrência; undefined não mexe.
  recurringTransactionId?: string | null;
  tags?: string[];
  // Calculado pelo use case quando o título muda; o cliente não envia.
  titleEdited?: boolean;
}

export type KeyedRecurrence = Pick<RecurringTransaction, 'statementKey' | 'title'>;

export type SalaryRecurrenceDay = Pick<RecurringTransaction, 'dayOfMonth' | 'nextExecution'>;

export type SalaryRecurrenceInput = SalaryRecurrenceDay & Pick<RecurringTransaction, 'amount'>;

export interface SalaryRowInput extends Pick<
  OfxTransaction,
  'externalId' | 'type' | 'amount' | 'date'
> {
  canSuggest?: boolean;
}

export interface SalaryRowSuggestion {
  occurrenceDate: Date;
  suggested: boolean;
}

export interface SalaryRowView {
  suggested: boolean;
  salaryOf: SalaryOf;
}

// Período em que a entrada conta se for marcada como salário.
export interface SalaryOf {
  recurringTransactionId: string;
  occurrenceDate: Date;
  periodStart: Date;
  periodEnd: Date;
}

export interface TransactionFiltersQuery {
  category?: string;
  startDate?: string;
  endDate?: string;
  periodId?: string;
  type?: TransactionType;
  accountId?: string;
  sort?: TransactionSort;
}

export interface MonthlySummaryEntry {
  income: number;
  expense: number;
  percentUsed: number | null;
  alert: string | null;
}

export interface OfxTransaction {
  externalId: string;
  type: TransactionType;
  amount: number;
  date: Date;
  title: string;
}

export interface OfxStatement {
  accountKey: string;
  // Primeiro dia coberto (meia-noite SP): DTSTART, período impresso ou a menor data de
  // lançamento. Ausente em fatura, que não tem período escolhido.
  from?: Date;
  // Último dia coberto pelo arquivo (meia-noite SP): DTEND ou a maior data de lançamento.
  // Ausente quando o arquivo não traz nenhum dos dois: cobertura desconhecida.
  through?: Date;
  transactions: OfxTransaction[];
  // Lançamentos que o parser não conseguiu ler e deixou de fora.
  discarded?: number;
}

export interface ImportedOwner {
  externalId: string;
  accountId: string;
}

export interface PreviousYield {
  externalId: string;
  amount: number;
}

export interface LimitedImportRows {
  rows: OfxTransaction[];
  discarded: number;
}

export interface BillStatement extends OfxStatement {
  through: Date;
  dueDate: Date;
  total: number | null;
}

export interface DatedRow {
  date: Date;
}

export interface PendingBillLine {
  date: Date;
  parts: string[];
}

export interface BillLine {
  accountId: string;
  title: string;
  amount: number;
  due: Date;
  dueDay: number;
  categoryId: string;
  categoryName: string;
}

export interface BillRange {
  first: number;
  last: number;
}

// title sem a marca de parcela.
export interface InstallmentLine extends BillLine {
  number: number;
  total: number;
}

export type ProjectedInstallment = Pick<
  InstallmentLine,
  'accountId' | 'due' | 'amount' | 'categoryId' | 'categoryName' | 'title' | 'number' | 'total'
>;

export type InstallmentSeriesKey = Pick<
  InstallmentLine,
  'accountId' | 'title' | 'total' | 'amount'
>;

export interface NubankBillEntry {
  date: Date;
  // Dia que entra no externalId: ids já gravados usam o ano de antes da correção da data.
  idDate: Date;
  title: string;
  card: boolean;
  negative: boolean;
  amount: number;
}

export type PendingNubankEntry = Omit<NubankBillEntry, 'negative' | 'amount'>;

export interface ReconcileRow {
  externalId: string;
  type: TransactionType;
  amount: number;
  date: Date;
}

export interface ReconcileCandidate {
  id: string;
  type: TransactionType;
  amount: number;
  date: Date;
  externalId: string | null;
  recurringTransactionId: string | null;
}

export type ReconcileMatch =
  // Já veio de outro arquivo (ex.: OFX do cartão antes do PDF da fatura).
  | { kind: 'imported'; transactionId: string }
  // Lançado no app (manual ou recorrência): confirmar liga a linha a ele em vez de duplicar.
  | { kind: 'existing'; transactionId: string };

export interface ReconcileOptions {
  samePeriod?: boolean;
  canMatch?: (row: ReconcileRow, candidate: ReconcileCandidate) => boolean;
}

export interface ReconcileBest {
  candidate: ReconcileCandidate;
  score: number;
}

export interface HistoryEntry {
  title: string;
  type: TransactionType;
  categoryId: string;
}

export interface IKnownTitle {
  words: Set<string>;
  categoryId: string;
}

export interface SuggestionRule {
  type: TransactionType;
  category: string;
  keywords: string[];
}

// "fallback" = nada identificou a compra; o front avisa para o usuário escolher.
export type SuggestionSource = 'history' | 'rule' | 'fallback';

export interface CategorySuggestion {
  categoryId: string | null;
  source: SuggestionSource;
}

export interface ImportCategorySuggester {
  suggest(title: string, type: TransactionType): CategorySuggestion;
}

export type ImportItemStatus =
  'new' | 'imported' | 'possible_duplicate' | 'bill_payment' | 'transfer' | 'savings';

export type SavingsDirection = 'deposit' | 'withdraw';

export interface ImportedBillPayment {
  type: TransactionType;
  amount: number;
  date: Date;
}

export interface StatementRow {
  externalId: string;
  type: TransactionType;
  amount: number;
  date: Date;
}

export interface StatementTransferRow extends StatementRow {
  transferOf: string;
}

export interface IStatementLinkRow {
  duplicateOf: string;
  type: TransactionType;
  amount: number;
}

export interface StatementSavingsRow extends StatementRow {
  title: string;
  savingsAccountId: string;
}

export interface TransferMatch {
  transactionId: string;
  accountId: string;
}

export interface BillingData {
  periodId: string;
  billDueDate: Date | null;
}

export interface LinkImportedData {
  externalId: string;
  amount: number;
  titleEdited: boolean;
}

export interface ITransaction {
  type: 'income' | 'expense';
  title: string;
  amount: number;
  category: string;
  description: string;
  date: Date;
  recurringTransactionId?: string;
  accountId?: string;
  idempotencyKey?: string;
  tags?: string[];
}

export interface TransactionFilters {
  category?: string;
  startDate?: Date;
  endDate?: Date;
  periodId?: string;
  type?: 'income' | 'expense';
  accountId?: string;
  sort?: TransactionSort;
}

export interface TransactionSummary {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  transactionCount: number;
}

export interface TransactionStats {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  averageIncome: number;
  averageExpense: number;
}

export interface CategoryChartData {
  categoryId: string;
  categoryName: string;
  total: number;
  percentage: number;
  color?: string;
}

export interface IAccountCategoryFlow {
  accountId: string;
  type: TransactionType;
  categoryId: string;
  categoryName: string;
  total: number;
  count: number;
}
