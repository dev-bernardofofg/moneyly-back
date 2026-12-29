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

// Texto que o banco põe antes do nome. Valem depois de juntar os espaços repetidos.
// Cada um engole o texto inteiro quando não há nome depois: sobra vazio, e vale o título.
export const PLACE_BANK_PREFIXES = [
  /^estorno - /i,
  /^transfer[êe]ncia (?:enviada|recebida)(?: pelo pix)?(?: -)?(?: |$)/i,
  /^pix (?:enviado|recebido)(?:: ?(?:cp ?: ?\d+-|\d+ (?=\d))?| |$)/i,
  /^compra no d[ée]bito:?(?: no estabelecimento| via nupay)?(?: |$)/i,
  /^pagamento de boleto(?: efetuado)?(?: -|:)?(?: |$)/i,
  // Raiz de CNPJ antes do nome.
  /^\d{2}\.\d{3}\.\d{3} /,
];
// A importação da fatura grava o estorno como 'Estorno de "Loja"': o lugar é o que está nas aspas.
export const PLACE_REFUND = /^estorno de ["“]([^"”]*)["”]?/i;
// Antes do "*" vem o intermediário, e a loja vem depois; nos demais nomes é o contrário.
export const PLACE_INTERMEDIARY = /^(?:dl|mp|pg|pag|ebn|ppro|mep|mlp)$/i;
// Marcas que aparecem escritas de vários jeitos.
export const PLACE_BRANDS = [
  { name: 'Uber', pattern: /\buber(?:rides|trip|eats)?\b/i },
  { name: '99Food', pattern: /\b99 ?food/i },
  { name: 'iFood', pattern: /\bif(?:oo)?d\b/i },
  { name: 'YouTube', pattern: /\byou ?tube/i },
  { name: 'GitHub', pattern: /\bgit ?hub/i },
];
export const PLACE_LONG_NUMBER = /\d{6,}/g;
// Parêntese que o limite de tamanho do título deixou aberto.
export const PLACE_CUT_PARENTHESIS = /\([^()]*$/;
export const PLACE_EDGE_DASH = /^- ?| ?-$/g;
// Em Pix e transferência "SA" pode ser sobrenome; "S A", "S.A.", "S. A." e "S/A" saem sempre.
export const PLACE_PERSON_TITLE = /^(?:transfer[êe]ncia|pix) /i;
export const PLACE_PERSON_SUFFIX = /(?:^| )(?:ltda|me|eireli|s(?:\. ?|[ /])a)\.?$/i;
export const PLACE_STORE_SUFFIX = /(?:^| )(?:ltda|me|eireli|s(?:\. ?|[ /])?a)\.?$/i;
export const PLACE_GLUED_WORDS = /(\p{Ll})(\p{Lu})/gu;
export const PLACE_MIN_GLUED_PIECE = 3;
export const PLACE_CONNECTORS = ['de', 'da', 'do', 'das', 'dos', 'e'];
// Primeira letra, a que vem depois de "&" e as iniciais com ponto: "C&A", "J.R.", "Amazon.com".
export const PLACE_CAPITAL_POSITIONS = /(^|&|\.(?=\p{L}(?!\p{L})))(\p{L})/gu;

// Como o extrato escreve cada forma de pagamento no começo do título.
export const PIX_TITLE =
  /^(?:pix (?:enviado|recebido)|transfer[êe]ncia (?:enviada|recebida) pelo pix)\b/i;
export const DEBIT_PURCHASE_TITLE = /^compra no d[ée]bito\b/i;
export const BOLETO_PAYMENT_TITLE = /^pagamento de boleto\b/i;
export const REFUND_TITLE = /^estorno\b/i;

export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 20;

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

export const TRANSACTION_LIST_SELECT = {
  ...TRANSACTION_BASE_SELECT,
  externalId: transactions.externalId,
  titleEdited: transactions.titleEdited,
  billDueDate: transactions.billDueDate,
  tags: transactions.tags,
} as const;

// Chave do título: sem acento, sem palavra com dígito (código de terminal) e só com letras.
export const TITLE_KEY_ACCENTS = /[\u0300-\u036f]/g;
export const TITLE_KEY_WORD_WITH_DIGIT = /\S*\d\S*/g;
export const TITLE_KEY_NON_LETTERS = /[^\p{L}]+/gu;
