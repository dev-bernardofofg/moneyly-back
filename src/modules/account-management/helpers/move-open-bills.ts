import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import { nearestDueDate } from '@modules/account/helpers/billing-date';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';

// Vencimento mudou: parado na data antiga, o informado somaria por cima das compras reagrupadas.
export const moveOpenBills = async (userId: string, card: Account) => {
  const rows = (await cardOpenBillRepository.findByUserId(userId))
    .filter((row) => row.accountId === card.id)
    .sort((a, b) => a.informedAt.getTime() - b.informedAt.getTime());
  // Apaga tudo antes de gravar: a data nova de uma linha pode ser a antiga de outra.
  for (const row of rows) await cardOpenBillRepository.remove(row);
  // Mês curto pode juntar duas faturas no mesmo vencimento: fica o informe mais recente.
  for (const { accountId, dueDate, amount, informedAt } of rows) {
    const movedDue = nearestDueDate(card.dueDay!, dueDate);
    await financialPeriodService.findOrCreatePeriodForDate(userId, movedDue);
    await cardOpenBillRepository.upsert({
      userId,
      accountId,
      dueDate: movedDue,
      amount,
      informedAt,
    });
  }
};
