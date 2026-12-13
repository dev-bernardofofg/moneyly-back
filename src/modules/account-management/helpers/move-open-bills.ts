import type { Account } from '@infra/db/schema.types';
import { financialPeriodService } from '@modules/financial-period';
import { invoiceDueDate } from '@modules/account/helpers/billing-date';
import { cardOpenBillRepository } from '@modules/account/repositories/card-open-bill.repository';

// Vencimento mudou: parado na data antiga, o informado somaria por cima das compras reagrupadas.
export const moveOpenBills = async (userId: string, card: Account) => {
  const rows = (await cardOpenBillRepository.findByUserId(userId))
    .filter((row) => row.accountId === card.id)
    .sort((a, b) => a.informedAt.getTime() - b.informedAt.getTime());
  // Apaga tudo antes de gravar: a data nova de uma linha pode ser a antiga de outra.
  for (const row of rows) await cardOpenBillRepository.remove(row);
  // Dois informes podem cair no mesmo ciclo: fica o mais recente.
  for (const { accountId, amount, informedAt } of rows) {
    // Mesmo ciclo em que as compras do dia do informe se reagrupam.
    const dueDate = invoiceDueDate(informedAt, card.closingDay!, card.dueDay!);
    await financialPeriodService.findOrCreatePeriodForDate(userId, dueDate);
    await cardOpenBillRepository.upsert({ userId, accountId, dueDate, amount, informedAt });
  }
};
