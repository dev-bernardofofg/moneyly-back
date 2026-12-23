import { spDayString, spMidnight } from '@core/helpers/dates';
import type {
  BillStatement,
  NubankBillEntry,
  OfxTransaction,
  PendingNubankEntry,
} from '../transaction.types';
import {
  INSTALLMENT_MARK,
  NUBANK_BILL_KEY,
  NUBANK_COMPANY_BILL_KEY,
  NUBANK_PDF_PREFIX,
} from '../transaction.constants';
import { isCarriedBalance } from './import-category-suggester';
import { nextOccurrenceOrder } from './occurrence-order';

const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const MONTH = MONTHS.join('|');

const DUE_DATE = new RegExp(`Data de vencimento:\\s*(\\d{1,2}) (${MONTH}) (\\d{4})`, 'i');
const TOTAL = /^Total a pagar R\$\s*([\d.]+,\d{2})\s*$/;
const SECTION = /^TRANSAÇÕES DE\b/;
const ENTRY_START = new RegExp(`^(\\d{1,2}) (${MONTH})\\b\\s*(.*)$`, 'i');
// Valor no fim da linha do lançamento; "R$" no meio de nota de encargos nunca conta.
const INLINE_AMOUNT = /^(.*?)\s*(?:^|\s)([−-])?R\$\s*([\d.]+,\d{2})$/;
// Lançamento de várias linhas: o valor vem sozinho numa linha, depois das notas.
const STANDALONE_AMOUNT = /^([−-])?R\$\s*([\d.]+,\d{2})$/;
const CARD_MARK = /^•+ \d{4}\s*/;
const PAYMENT = /^Pagamento em\b/i;
// Estorno de compra traz a loja entre aspas e não repete o "•••• 1234"; o de juros não tem aspas.
const REFUND = /^Estorno de ["“]/i;
// A fatura PJ cumprimenta com a raiz do CNPJ antes do nome; a pessoal, só com o nome.
const COMPANY_GREETING = /Olá,\s*\d{2}\.\d{3}\.\d{3}\b/;

const toCents = (value: string) => Number(value.replace(/\D/g, ''));

/**
 * Texto extraído da fatura em PDF do Nubank. Só vale o que está depois de "TRANSAÇÕES DE".
 * Lançamento começa em "07 OUT" e o valor ("R$ 8,50", crédito "−R$ 8,50") está no fim da
 * mesma linha ou sozinho numa linha adiante; notas de encargos citam "R$" no texto.
 * Viram transação só compras (com "•••• 1234" ou "Parcela N/M"), seus estornos e o pagamento;
 * saldos, juros, multa e IOF de dívida são contabilidade do banco e entram no ajuste único
 * que fecha a soma com o total da fatura.
 */
export function parseNubankBill(text: string): BillStatement | null {
  if (!/Nubank/i.test(text)) return null;
  const lines = text.split(/\r?\n/).map((line) => line.trim());

  const dueMatch = text.match(DUE_DATE);
  if (!dueMatch || !lines.some((line) => SECTION.test(line))) return null;
  const dueMonth = MONTHS.indexOf(dueMatch[2]!.toUpperCase());
  const dueYear = Number(dueMatch[3]);
  const dueDate = spMidnight(
    `${dueYear}-${String(dueMonth + 1).padStart(2, '0')}-${dueMatch[1]!.padStart(2, '0')}`
  );

  const entries: NubankBillEntry[] = [];
  let inSection = false;
  let pending: PendingNubankEntry | null = null;

  const push = (negative: boolean, value: string) => {
    if (!pending) return;
    entries.push({ ...pending, negative, amount: toCents(value) });
    pending = null;
  };

  for (const line of lines) {
    if (SECTION.test(line)) {
      inSection = true;
      continue;
    }
    if (!inSection) continue;

    const start = line.match(ENTRY_START);
    if (start) {
      const [, day, monthName, rest] = start;
      const month = MONTHS.indexOf(monthName!.toUpperCase());
      // Lançamento não traz ano: mês posterior ao do vencimento é do ano anterior.
      const year = month > dueMonth ? dueYear - 1 : dueYear;
      const monthPart = String(month + 1).padStart(2, '0');
      const dayPart = day!.padStart(2, '0');
      const idDate = spMidnight(`${year}-${monthPart}-${dayPart}`);
      // Compra não é depois do vencimento: parcela de um ano atrás, no mês do vencimento, é do ano anterior.
      let date = idDate;
      if (idDate > dueDate) date = spMidnight(`${year - 1}-${monthPart}-${dayPart}`);
      const inline = rest!.match(INLINE_AMOUNT);
      const head = (inline ? inline[1]! : rest!).trim();
      pending = {
        date,
        idDate,
        card: CARD_MARK.test(head),
        title: head.replace(CARD_MARK, '').replace(/\s+/g, ' ').trim().slice(0, 100),
      };
      if (inline) push(Boolean(inline[2]), inline[3]!);
      continue;
    }

    const standalone = pending && line.match(STANDALONE_AMOUNT);
    if (standalone) push(Boolean(standalone[1]), standalone[2]!);
  }

  const occurrences = new Map<string, number>();
  let accountKey = NUBANK_BILL_KEY;
  if (COMPANY_GREETING.test(text)) accountKey = NUBANK_COMPANY_BILL_KEY;
  const transactions: OfxTransaction[] = [];
  let purchases = 0;
  let carried = 0;
  for (const entry of entries) {
    if (entry.amount === 0 || !entry.title) continue;
    const isRefund = entry.negative && REFUND.test(entry.title);
    const isPurchase = entry.card || INSTALLMENT_MARK.test(entry.title) || isRefund;
    const isPayment = !isPurchase && entry.negative && PAYMENT.test(entry.title);
    const isCarried = !entry.negative && isCarriedBalance(entry.title, 'expense', 'credit_card');
    if (!isPurchase && !isPayment && !isCarried) continue;
    // Vai como linha, que a prévia trata como movimento da fatura e não importa (igual ao Inter).
    if (isCarried) carried += entry.amount;
    if (isPurchase) purchases += entry.negative ? -entry.amount : entry.amount;

    // Sem id no PDF: dia + valor + título + ordem, estável ao reimportar a mesma fatura.
    // O dia do id segue o ano antigo: trocá-lo faria a fatura já importada voltar como nova.
    const key = `${entry.idDate.toISOString().slice(0, 10)}:${entry.amount}:${entry.title}`;
    const order = nextOccurrenceOrder(occurrences, key);
    transactions.push({
      externalId: `${NUBANK_PDF_PREFIX}${accountKey}:${key}:${order}`.slice(0, 200),
      type: entry.negative ? 'income' : 'expense',
      amount: entry.amount,
      date: entry.date,
      title: entry.title,
    });
  }

  if (entries.length === 0) return null;
  const through = new Date(Math.max(...entries.map((entry) => entry.date.getTime())));
  const totalMatch = lines.map((line) => line.match(TOTAL)).find(Boolean);
  const total = totalMatch ? toCents(totalMatch[1]!) : null;

  // O total já desconta o pagamento, por isso ele fica fora desta soma. O saldo rolado da fatura
  // anterior também: as compras dele já foram gasto lá, e como despesa contariam duas vezes.
  const adjustment = total === null ? 0 : total - purchases - carried;
  if (adjustment !== 0) {
    transactions.push({
      externalId: `${accountKey}:${spDayString(dueDate)}:ajuste`,
      type: adjustment < 0 ? 'income' : 'expense',
      amount: Math.abs(adjustment),
      date: through,
      title: 'Encargos e saldos da fatura Nubank',
    });
  }

  if (transactions.length === 0) return null;
  return { accountKey, through, dueDate, total, transactions };
}
