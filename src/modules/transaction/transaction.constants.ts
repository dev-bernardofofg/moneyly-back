import { DAY_MS } from '@core/helpers/dates.constants';
import { categories, transactions } from '@infra/db/schema';

export const TITLE_HISTORY_LIMIT = 2000;

// Duas descrições são parecidas quando mais da metade das palavras é igual.
export const MIN_SHARED_WORDS = 0.5;

export const RECONCILE_MARGIN_MS = 3 * DAY_MS;
export const LINK_NOT_IN_ACCOUNT_MESSAGE = 'O lançamento indicado não pertence a esta conta';
export const TRANSFER_MATCH_WINDOW_MS = DAY_MS;
export const BILL_PAYMENT_MAX_GAP_DAYS = 20;

// Limites da confirmação: a prévia aplica os mesmos, senão mostra linha que o confirm recusa.
export const IMPORT_MAX_ITEMS = 2000;
export const IMPORT_MAX_AMOUNT = 999999999;
export const IMPORT_MAX_TITLE = 100;
export const IMPORT_MAX_EXTERNAL_ID = 200;
export const IMPORT_HASH_LENGTH = 32;
// base64url de 3 MB de arquivo: o corpo JSON precisa caber nos 4,5 MB que a Vercel aceita antes do Express.
export const IMPORT_MAX_FILE_BASE64_LENGTH = 4_000_000;
// Fatura e extrato mensal cabem em poucas páginas; um PDF maior é lido inteiro pelo pdf.js só para ser recusado.
export const IMPORT_MAX_PDF_PAGES = 100;

// Começo do externalId das linhas lidas de PDF. Extrato usa o mesmo: filtrar também pela conta.
export const NUBANK_PDF_PREFIX = 'nubank-pdf:';
export const INTER_PDF_PREFIX = 'inter-pdf:';
// Um lançamento real ocupa até 3 linhas; mais que isso é texto sem valor e não pode crescer sem limite.
export const INTER_BILL_MAX_ENTRY_LINES = 8;
export const INTER_STATEMENT_MAX_LINE_LENGTH = 500;
export const BILL_LINE_PREFIXES = [NUBANK_PDF_PREFIX, INTER_PDF_PREFIX];
// Linhas de PDF sem o prefixo: rendimento do extrato e ajuste da fatura Nubank.
export const NUBANK_YIELD_ID = /^nubank:conta:\d+-\d+:rendimento:/;
export const NUBANK_ADJUSTMENT_ID = /^nubank:fatura:(pj:)?[\d-]+:ajuste/;

// A fatura em PDF não traz número de conta: a chave separa só o cartão PJ do pessoal.
export const NUBANK_BILL_KEY = 'nubank:fatura';
export const NUBANK_COMPANY_BILL_KEY = 'nubank:fatura:pj';

// A 1ª parcela leva o resto da divisão: até 1 centavo por parcela ainda é a mesma compra.
export const INSTALLMENT_TOLERANCE_CENTS = 1;

// Marca de parcela no título: Nubank "Parcela 2/3"; Inter "(Parcela 03 de 04)", às vezes no meio do
// título. Três dígitos no máximo: o título vem de arquivo, e cada número vira uma parcela projetada.
export const INSTALLMENT_MARK = /\(?Parcela (\d{1,3})(?!\d)(?:\/| de )(\d{1,3})(?!\d)\)?/i;
// Filtro largo no banco para o que INSTALLMENT_MARK pode casar; a marca exata é conferida no código.
export const INSTALLMENT_TITLE_LIKE = '%parcela%';

// Títulos que o extrato do Nubank ganha para os movimentos da caixinha (ver nubank-statement-parser).
export const SAVINGS_DEPOSIT_TITLE = 'Dinheiro guardado';
export const SAVINGS_WITHDRAW_TITLE = 'Dinheiro resgatado';

// "Transferência enviada pelo Pix FULANO - MERCADO PAGO IP LTDA. (0323)": depois do nome vem o banco
// de quem recebe, igual para pessoas diferentes e às vezes com cara de loja ("mercado").
export const RECEIVER_BANK =
  /^(transfer[êe]ncia (?:enviada|recebida)(?: pelo pix)?(?:\s-)?\s+.+?)\s-\s.*$/i;

// Excedente do valor informado da fatura: não tem compra, então não tem categoria.
export const CARD_UNPOSTED_CATEGORY = { id: 'card-unposted', name: 'Não detalhado' };
export const CARD_UNPOSTED_TITLE = 'Previsto e informado no cartão, ainda sem lançamento';

export const SALARY_CHECKING_ONLY_MESSAGE = 'Salário só entra em conta corrente';

export const WRONG_ACCOUNT_TYPE = {
  checking: 'Extrato de conta só entra em conta corrente. Escolha uma conta corrente.',
  credit_card: 'Fatura só entra em cartão. Escolha um cartão.',
};

export const TRANSACTION_BASE_SELECT = {
  id: transactions.id,
  periodId: transactions.periodId,
  recurringTransactionId: transactions.recurringTransactionId,
  overtimeRecordId: transactions.overtimeRecordId,
  accountId: transactions.accountId,
  type: transactions.type,
  title: transactions.title,
  amount: transactions.amount,
  description: transactions.description,
  date: transactions.date,
  createdAt: transactions.createdAt,
  updatedAt: transactions.updatedAt,
  category: { id: categories.id, name: categories.name },
} as const;
