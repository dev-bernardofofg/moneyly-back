import type { Account } from '@infra/db/schema.types';
import type { DbTransaction } from '@modules/financial-period/financial-period.types';
import { rebilledDueDate } from '@modules/account/helpers/billing-date';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';

// "Paga" é o par exato (cartão, vencimento): sem acompanhar a fatura, o pagamento quitaria a vizinha.
export const moveBillPayments = async (
  tx: DbTransaction,
  userId: string,
  previous: Account,
  card: Account
) => {
  const payments = await cardBillPaymentRepository.findByAccountIds(userId, [card.id]);
  // Dois pagamentos podem cair na mesma fatura (sobra de dias antigos): vale o mais recente.
  const moved = [...payments]
    .sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())
    .map((payment) => ({
      ...payment,
      dueDate: rebilledDueDate(payment.dueDate, previous, card)!,
    }));
  await cardBillPaymentRepository.replace(payments, moved, tx);
};
