export const HISTORY_SIZE = 6;

export const PARTIAL_START_DAYS = 7;
export const LATE_STATEMENT_DAYS = 3;
export const AVERAGE_SIZE = 5;

// Faturas lidas antes do período: o pagamento quita a fechada mais próxima da data dele.
export const MONEY_FLOW_BILL_MONTHS_BACK = 2;

export const OPEN_BILL_LOOKAHEAD = 12;

export const MONTHS_PER_YEAR = 12;
export const HISTORY_BILLS_BACK = 12;
export const HISTORY_BILLS_AHEAD = 12;

// Aberto, o que contém hoje e o anterior: no dia do fechamento o aberto só começa amanhã.
export const PREVIOUS_BALANCE_PERIODS = 3;

// Dia sem registro (cron que falhou) usa o de até tantos dias antes.
export const SNAPSHOT_TOLERANCE_DAYS = 3;

export const PLACES_LIMIT = 5;

// Texto que o banco põe antes do nome. Valem depois de juntar os espaços repetidos.
// Cada um engole o texto inteiro quando não há nome depois: sobra vazio, e vale o título.
export const PLACE_BANK_PREFIXES = [
  /^transfer[êe]ncia (?:enviada|recebida)(?: pelo pix)?(?: -)?(?: |$)/i,
  /^pix (?:enviado|recebido)(?:: ?(?:cp ?: ?\d+-)?| |$)/i,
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
