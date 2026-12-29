import { daysBetween } from '@core/helpers/dates';
import type { RecurringTransaction } from '@infra/db/schema.types';
// Arquivo direto: o index de transaction importa este módulo de volta.
import { INSTALLMENT_MARK } from '@modules/transaction/transaction.constants';
import { recurrenceKey, titleKey } from '@modules/transaction/helpers/title-key';
import { PAYMENT_AMOUNT_TOLERANCE } from '../recurring-transaction.constants';
import type {
  IKeyed,
  IKeyedRow,
  IPaymentAccounts,
  IPaymentPair,
  PaymentMatchInput,
} from '../recurring-transaction.types';
import { getOccurrenceKey } from './occurrence-key';
import { salaryOccurrenceNear } from './salary-occurrence';

export const isPayableRecurrence = ({ isActive, type, frequency }: RecurringTransaction) =>
  isActive && type === 'expense' && frequency === 'monthly';

const pairOf = (
  { item: row, key, isInstallment }: IKeyedRow,
  { item: recurrence, key: recurrenceTitleKey }: IKeyed<RecurringTransaction>,
  { defaultAccountId, activeAccountIds }: IPaymentAccounts
): IPaymentPair | null => {
  let accountId = defaultAccountId;
  if (recurrence.accountId && activeAccountIds.has(recurrence.accountId)) {
    accountId = recurrence.accountId;
  }
  if (accountId !== row.accountId) return null;

  // Chave vazia (título só com números) não identifica cobrança nenhuma.
  if (!key || key !== recurrenceTitleKey) return null;

  // Parcela de compra na mesma loja tem a chave da assinatura.
  if (isInstallment && !recurrence.totalInstallments) return null;

  const amount = Number(recurrence.amount);
  const difference = Math.abs(row.amount - amount);
  if (difference > amount * PAYMENT_AMOUNT_TOLERANCE) return null;

  const occurrence = salaryOccurrenceNear(recurrence, row.date);
  if (!occurrence) return null;

  return {
    rowId: row.id,
    recurrenceId: recurrence.id,
    occurrenceKey: getOccurrenceKey(recurrence.id, occurrence),
    distance: Math.abs(daysBetween(row.date, occurrence)),
    difference,
  };
};

export const matchRecurringPayments = ({
  rows,
  recurrences,
  defaultAccountId,
  activeAccountIds,
  paidKeys,
}: PaymentMatchInput): Map<string, string> => {
  // As chaves saem antes do cruzamento: as regex por par travam o event loop num arquivo grande.
  const payable = recurrences
    .filter(isPayableRecurrence)
    .map((item) => ({ item, key: recurrenceKey(item) }));
  // O mesmo lançamento pode vir com o título digitado e o do banco: a marca de um vale para os dois.
  const installmentIds = new Set(
    rows.filter(({ title }) => INSTALLMENT_MARK.test(title)).map(({ id }) => id)
  );
  const keyedRows = rows.map((item) => ({
    item,
    key: titleKey(item.title),
    isInstallment: installmentIds.has(item.id),
  }));
  const pairs: IPaymentPair[] = [];
  for (const row of keyedRows) {
    for (const recurrence of payable) {
      const pair = pairOf(row, recurrence, { defaultAccountId, activeAccountIds });
      if (pair) pairs.push(pair);
    }
  }
  pairs.sort((a, b) => a.distance - b.distance || a.difference - b.difference);

  const matches = new Map<string, string>();
  const taken = new Set(paidKeys);
  for (const { rowId, recurrenceId, occurrenceKey } of pairs) {
    if (matches.has(rowId) || taken.has(occurrenceKey)) continue;
    matches.set(rowId, recurrenceId);
    taken.add(occurrenceKey);
  }
  return matches;
};
