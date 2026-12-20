import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import { closingDateOf, rebilledDueDate } from '@modules/account/helpers/billing-date';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';
import type { OpenBillMove } from '../account-management.types';

// Fechamento ou vencimento mudou: o informado acompanha as compras da mesma fatura, senão soma sobre elas.
// Lê antes de mover os pagamentos: "paga" compara com o vencimento antigo.
export const planOpenBillMove = async (
  userId: string,
  previous: Account,
  card: Account
): Promise<OpenBillMove> => {
  const [rows, payments] = await Promise.all([
    cardOpenBillRepository.findByUserId(userId),
    cardBillPaymentRepository.findByAccountIds(userId, [card.id]),
  ]);
  // Dois informes podem cair na mesma fatura nova: o replace grava em ordem, fica o mais recente.
  const own = rows
    .filter((row) => row.accountId === card.id)
    .sort((a, b) => a.informedAt.getTime() - b.informedAt.getTime());
  // Fatura já paga está quitada: o valor informado dela não tem para onde ir.
  const paid = new Set(payments.map((payment) => payment.dueDate.getTime()));
  const moved = own
    .filter((row) => !paid.has(row.dueDate.getTime()))
    .map(({ accountId, amount, informedAt, dueDate }) => ({
      userId,
      accountId,
      amount,
      informedAt,
      dueDate: rebilledDueDate(dueDate, previous, card)!,
    }));
  for (const { dueDate } of moved) {
    const closing = closingDateOf(dueDate, card.closingDay!, card.dueDay!);
    await financialPeriodService.findOrCreatePeriodForDate(userId, closing);
  }
  return { removed: own, added: moved };
};
