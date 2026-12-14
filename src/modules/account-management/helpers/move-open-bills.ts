import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardBillPaymentRepository } from '@modules/account/repositories/card-bill-payment.repository';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';

// Fechamento ou vencimento mudou: parado na data antiga, o informado somaria sobre compras reagrupadas.
export const moveOpenBills = async (userId: string, card: Account) => {
  const [rows, payments] = await Promise.all([
    cardOpenBillRepository.findByUserId(userId),
    cardBillPaymentRepository.findByAccountIds(userId, [card.id]),
  ]);
  const own = rows
    .filter((row) => row.accountId === card.id)
    .sort((a, b) => a.informedAt.getTime() - b.informedAt.getTime());
  // Fatura já paga está quitada: o valor informado dela não tem para onde ir.
  const paid = new Set(payments.map((payment) => payment.dueDate.getTime()));
  const moved = own
    .filter((row) => !paid.has(row.dueDate.getTime()))
    .map(({ accountId, amount, informedAt }) => ({
      userId,
      accountId,
      amount,
      informedAt,
      // Mesmo ciclo em que as compras do dia do informe se reagrupam.
      dueDate: invoiceDueDate(informedAt, card.closingDay!, card.dueDay!),
    }));
  for (const { dueDate } of moved) {
    await financialPeriodService.findOrCreatePeriodForDate(userId, dueDate);
  }
  // Dois informes podem cair no mesmo ciclo: fica o mais recente.
  await cardOpenBillRepository.replace(own, moved);
};
