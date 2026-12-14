import type { Account } from '@infra/db/schema.types';
import { isBillClosed, nearestDueDate } from '@modules/account/helpers/billing-date';
import { accountRepository } from '@modules/account/repositories/account.repository';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import type { ImportedBillPayment } from '../transaction.types';
import { settledDueDate } from '../helpers/settled-due-date';
import { billTotal } from './bill-total.use-case';
import { projectedInstallments } from './projected-installments.use-case';

/**
 * Pagamentos de fatura vindos de extrato. No extrato do cartão o cartão é o próprio; no da
 * conta corrente só dá para saber com um cartão ativo ou com o valor igual ao total de uma
 * fatura. Sem certeza, não marca: o usuário marca à mão.
 */
export const registerImportedBillPayments = async (
  userId: string,
  account: Account,
  payments: ImportedBillPayment[]
): Promise<number> => {
  let registered = 0;
  const cards =
    account.type === 'credit_card'
      ? [account]
      : (await accountRepository.findActiveByUserId(userId)).filter(
          (candidate) => candidate.type === 'credit_card'
        );

  if (payments.length === 0 || cards.length === 0) return registered;
  // Uma vez só: as parcelas saem das faturas importadas, que não mudam durante o laço.
  const installments = await projectedInstallments(userId, cards);

  for (const payment of payments) {
    const expectedType = account.type === 'credit_card' ? 'income' : 'expense';
    if (payment.type !== expectedType || cards.length === 0) continue;

    let card: Account | undefined;
    let dueDate: Date | null = null;
    if (cards.length === 1) {
      card = cards[0];
      dueDate = await settledDueDate(userId, card!, payment, installments);
    } else {
      for (const candidate of cards) {
        const due = nearestDueDate(candidate.dueDay!, payment.date);
        if (!isBillClosed(due, payment.date, candidate.closingDay!, candidate.dueDay!)) continue;
        if ((await billTotal(userId, candidate, due, installments)) === payment.amount) {
          card = candidate;
          dueDate = due;
          break;
        }
      }
    }
    if (!card || !dueDate) continue;

    const marked = await cardBillPaymentRepository.markImported({
      userId,
      accountId: card.id,
      dueDate,
    });
    if (marked) registered++;
  }
  return registered;
};
