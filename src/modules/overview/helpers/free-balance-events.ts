import type {
  BillAmount,
  ICountedEntry,
  IFreeBalanceEvent,
  FreeBalanceEventKind,
} from '../overview.types';
import { carryCreditToNextBill } from './card-bills';

const toEntryEvent = ({
  type,
  amount,
  date,
  name,
  accountId,
}: ICountedEntry): IFreeBalanceEvent => {
  let kind: FreeBalanceEventKind = 'recurring_expense';
  if (type === 'income') kind = 'income';
  return { date: date.toISOString(), kind, name, amount, accountId };
};

const toBillEvent = (
  { accountId, due, amount }: BillAmount,
  cardNames: ReadonlyMap<string, string>
): IFreeBalanceEvent => {
  let name = '';
  const cardName = cardNames.get(accountId);
  if (cardName) name = cardName;
  return { date: due.toISOString(), kind: 'card_bill', name, amount, accountId };
};

/** Os mesmos itens somados no Saldo Livre, por data. */
export const buildFreeBalanceEvents = (
  entries: ICountedEntry[],
  bills: BillAmount[],
  cardNames: ReadonlyMap<string, string>
): IFreeBalanceEvent[] => {
  // Aqui só junta cartão e vencimento iguais: as faturas chegam sem valor negativo para abater.
  const billEvents = carryCreditToNextBill(bills)
    .filter(({ amount }) => amount > 0)
    .map((bill) => toBillEvent(bill, cardNames));

  return [...entries.map(toEntryEvent), ...billEvents].sort((a, b) => a.date.localeCompare(b.date));
};
