import {
  BOLETO_PAYMENT_TITLE,
  DEBIT_PURCHASE_TITLE,
  INSTALLMENT_MARK,
  PIX_TITLE,
  REFUND_TITLE,
} from '../transaction.constants';
import type {
  IInstallment,
  ITransactionListItem,
  ITransactionListRow,
  PaymentMethod,
} from '../transaction.types';
import { placeName } from './place-name';

const readPaymentMethod = (title: string): PaymentMethod | null => {
  if (REFUND_TITLE.test(title)) return 'refund';
  if (PIX_TITLE.test(title)) return 'pix';
  if (DEBIT_PURCHASE_TITLE.test(title)) return 'debit';
  if (BOLETO_PAYMENT_TITLE.test(title)) return 'boleto';
  return null;
};

const readInstallment = (title: string): IInstallment | null => {
  const mark = title.match(INSTALLMENT_MARK);
  if (!mark) return null;
  return { number: Number(mark[1]), total: Number(mark[2]) };
};

export const toTransactionListItem = ({
  externalId,
  titleEdited,
  ...row
}: ITransactionListRow): ITransactionListItem => {
  // Só o texto do banco é limpo e lido: o que a pessoa escreveu aparece como está.
  if (!externalId || titleEdited) {
    return { ...row, displayTitle: row.title, paymentMethod: null, installment: null };
  }
  return {
    ...row,
    displayTitle: placeName(row.title),
    paymentMethod: readPaymentMethod(row.title),
    installment: readInstallment(row.title),
  };
};
