import type {
  CategoryRef,
  HistoryEntry,
  ImportCategorySuggester,
  IKnownTitle,
  SuggestionRule,
  TransactionType,
} from '../transaction.types';
import { MIN_SHARED_WORDS } from '../transaction.constants';

// Ruído de descrição bancária: não diz nada sobre o que foi comprado.
const NOISE = new Set([
  'compra',
  'compras',
  'cartao',
  'debito',
  'credito',
  'deb',
  'cred',
  'pix',
  'enviado',
  'enviada',
  'recebido',
  'recebida',
  'pagamento',
  'pagto',
  'pag',
  'transferencia',
  'transf',
  'ted',
  'doc',
  'tef',
  'mc',
  'visa',
  'elo',
  'master',
  'mastercard',
  'nacional',
  'internacional',
  'parcela',
  'parc',
  'em',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'para',
  'por',
  'pelo',
  'estorno',
  'com',
  'ltda',
  'me',
  'eireli',
  'sa',
  'br',
  'brasil',
  'loja',
  'online',
  'app',
  'conta',
  'cc',
  'ag',
  'boleto',
  'qr',
  'code',
]);

// Palavra-chave (ou frase) → nome da categoria global (seed). Primeira regra que casa vence,
// por isso Compras ("mercado livre") vem antes de Alimentação ("mercado").
const RULES: SuggestionRule[] = [
  {
    type: 'income',
    category: 'Salário',
    keywords: ['salario', 'folha', 'proventos', 'vencimentos', 'remuneracao'],
  },
  {
    type: 'income',
    category: 'Investimentos',
    keywords: [
      'rendimento',
      'rendimentos',
      'juros',
      'dividendo',
      'dividendos',
      'cdb',
      'tesouro',
      'resgate',
      'resgatado',
    ],
  },
  {
    type: 'expense',
    category: 'Investimentos',
    keywords: ['dinheiro guardado'],
  },
  {
    type: 'expense',
    category: 'Compras',
    keywords: [
      'mercado livre',
      'mercadolivre',
      'amazon',
      'magalu',
      'magazine luiza',
      'shopee',
      'americanas',
      'aliexpress',
      'shein',
      'kabum',
    ],
  },
  {
    type: 'expense',
    category: 'Alimentação',
    keywords: [
      'ifood',
      'restaurante',
      'padaria',
      'panificadora',
      'mercado',
      'supermercado',
      'atacadao',
      'assai',
      'carrefour',
      'lanchonete',
      'pizzaria',
      'burger',
      'mcdonalds',
      'acougue',
      'hortifruti',
      'cafe',
      'cafeteria',
      'rappi',
      'sorveteria',
      'food',
      'pizza',
      'burguer',
      'hamburgueria',
      'cafes',
      'acai',
    ],
  },
  {
    type: 'expense',
    category: 'Transporte',
    keywords: [
      'uber',
      'cabify',
      'posto',
      'combustivel',
      'gasolina',
      'shell',
      'ipiranga',
      'petrobras',
      'estacionamento',
      'pedagio',
      'metro',
      'onibus',
      'sem parar',
      'veloe',
    ],
  },
  {
    type: 'expense',
    category: 'Moradia',
    keywords: ['aluguel', 'condominio', 'iptu', 'imobiliaria'],
  },
  {
    type: 'expense',
    category: 'Saúde',
    keywords: [
      'farmacia',
      'drogaria',
      'drogasil',
      'droga raia',
      'pague menos',
      'hospital',
      'clinica',
      'laboratorio',
      'odonto',
      'dentista',
      'unimed',
      'hapvida',
      'amil',
      'academia',
      'smartfit',
    ],
  },
  {
    type: 'expense',
    category: 'Educação',
    keywords: [
      'escola',
      'colegio',
      'faculdade',
      'universidade',
      'curso',
      'cursos',
      'udemy',
      'alura',
      'livraria',
    ],
  },
  {
    type: 'expense',
    category: 'Lazer',
    keywords: [
      'netflix',
      'spotify',
      'cinema',
      'cinemark',
      'steam',
      'playstation',
      'xbox',
      'disney',
      'hbo max',
      'prime video',
      'youtube',
      'ingresso',
      'ingressos',
      'sympla',
      'deezer',
      'globoplay',
    ],
  },
  {
    type: 'expense',
    category: 'Vestuário',
    keywords: [
      'renner',
      'riachuelo',
      'cea',
      'zara',
      'hering',
      'centauro',
      'netshoes',
      'calcados',
      'roupas',
    ],
  },
  {
    type: 'expense',
    category: 'Contas',
    keywords: [
      'luz',
      'energia',
      'enel',
      'celpe',
      'neoenergia',
      'cemig',
      'copel',
      'agua',
      'compesa',
      'sabesp',
      'saneamento',
      'internet',
      'vivo',
      'claro',
      'tim',
      'telefone',
      'telefonia',
      'gas',
      'fatura',
      'iof',
      'juros',
      'tarifa',
      'anuidade',
      'multa',
      'encargos',
    ],
  },
];

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z\s]/g, ' ');

// "Transferência enviada pelo Pix FULANO - MERCADO PAGO IP LTDA. (0323)": depois do nome vem o banco
// de quem recebe, igual para pessoas diferentes e às vezes com cara de loja ("mercado").
const RECEIVER_BANK =
  /^(transfer[êe]ncia (?:enviada|recebida)(?: pelo pix)?(?:\s-)?\s+.+?)\s-\s.*$/i;

// Tokens significativos: sem números, datas, ruído bancário e palavras de 1-2 letras.
export const significantTokens = (title: string): string[] =>
  normalize(title.replace(RECEIVER_BANK, '$1'))
    .split(/\s+/)
    .filter((token) => token.length > 2 && !NOISE.has(token));

// Cartão gruda palavras ("DL*UberRides", "VersadoCafes"): separar o camelCase expõe a
// palavra-chave. Só para as regras; a chave do histórico segue a descrição original.
const ruleText = (title: string) =>
  [title, title.replace(/([a-z])([A-Z])/g, '$1 $2')]
    .map((text) => significantTokens(text).join(' '))
    .join(' ');

// Pagamento de fatura não é renda nem despesa: as compras do cartão já representam esse
// dinheiro. Na fatura aparece como crédito ("PAGAMENTO ON LINE"); no extrato da conta, como
// débito ("PAGAMENTO FATURA CARTAO").
const CARD_SIDE =
  /\b(pagamento|pagto|pgto)\b.*\b(on ?line|fatura|efetuado|recebido)\b|^\s*pagamento em\b/;
const ACCOUNT_SIDE = /\b(pagamento|pagto|pgto|pag)\b.*\bfatura\b|\bfatura\b.*\bcartao\b/;

export const isBillPayment = (
  title: string,
  type: TransactionType,
  accountType: 'checking' | 'credit_card' | 'savings'
): boolean => {
  const text = normalize(title);
  return accountType === 'credit_card'
    ? type === 'income' && CARD_SIDE.test(text)
    : type === 'expense' && ACCOUNT_SIDE.test(text);
};

// Saldo da fatura anterior relançado na fatura aberta ("Valor pendente do mês anterior
// (rotativo)"). As compras dele já estão na fatura anterior, e o crédito do pagamento que o
// anula fica fora como pagamento de fatura: como despesa, contaria a fatura anterior de novo.
const CARRIED_BALANCE = /^\s*(valor pendente|saldo restante)\b.*\banterior\b/;

export const isCarriedBalance = (
  title: string,
  type: TransactionType,
  accountType: 'checking' | 'credit_card' | 'savings'
): boolean =>
  accountType === 'credit_card' && type === 'expense' && CARRIED_BALANCE.test(normalize(title));

// Uma entrada por descrição. Histórico vem do mais recente: a primeira categoria vista vence.
const knownTitles = (history: HistoryEntry[]): Map<string, IKnownTitle> => {
  const known = new Map<string, IKnownTitle>();
  for (const { title, categoryId } of history) {
    const tokens = significantTokens(title);
    const key = tokens.join(' ');
    if (key && !known.has(key)) known.set(key, { words: new Set(tokens), categoryId });
  }
  return known;
};

// Uma palavra solta em comum não basta: sobrenome e "serviços" juntam quem não tem relação.
const mostSimilar = (tokens: string[], known: Iterable<IKnownTitle>): string | null => {
  const words = new Set(tokens);
  let best: string | null = null;
  let bestShare = MIN_SHARED_WORDS;
  for (const entry of known) {
    const shared = [...words].filter((word) => entry.words.has(word)).length;
    const share = shared / Math.max(words.size, entry.words.size);
    if (share <= bestShare) continue;
    bestShare = share;
    best = entry.categoryId;
  }
  return best;
};

/**
 * Ordem: (1) mesma descrição no histórico do usuário, (2) regra por palavra-chave,
 * (3) histórico com descrição parecida, (4) "Outros". A descrição idêntica vem antes porque
 * reflete a escolha do próprio usuário, inclusive em importações anteriores que ele corrigiu;
 * descrição parecida é mais fraca que uma regra explícita. Saída só aprende com saída: quem me pagou
 * não diz com o que eu gastei. Entrada olha as saídas depois das entradas: estorno repete a compra.
 */
export function buildImportCategorySuggester(
  history: HistoryEntry[],
  categories: CategoryRef[],
  fallbackName = 'Outros'
): ImportCategorySuggester {
  const idByName = new Map<string, string>();
  for (const category of categories) {
    const name = normalize(category.name).trim();
    if (!idByName.has(name)) idByName.set(name, category.id);
  }
  const categoryId = (name: string): string | null => {
    const id = idByName.get(normalize(name).trim());
    if (id === undefined) return null;
    return id;
  };
  const fallback = categoryId(fallbackName);

  // "Outros" não ensina nada: são justamente as linhas que ficaram sem identificação.
  const known = history.filter((entry) => entry.categoryId !== fallback);
  const expenses = knownTitles(known.filter((entry) => entry.type === 'expense'));
  const incomes = knownTitles(known.filter((entry) => entry.type === 'income'));
  const sourcesOf = { expense: [expenses], income: [incomes, expenses] };

  return {
    suggest(title, type) {
      const tokens = significantTokens(title);
      const key = tokens.join(' ');
      const sources = sourcesOf[type];
      for (const source of sources) {
        const exact = source.get(key);
        if (exact) return { categoryId: exact.categoryId, source: 'history' };
      }

      const text = ruleText(title);
      for (const rule of RULES) {
        if (rule.type !== type) continue;
        if (rule.keywords.some((keyword) => ` ${text} `.includes(` ${keyword} `))) {
          const id = categoryId(rule.category);
          if (id) return { categoryId: id, source: 'rule' };
        }
      }

      for (const source of sources) {
        const similar = mostSimilar(tokens, source.values());
        if (similar) return { categoryId: similar, source: 'history' };
      }

      return { categoryId: fallback, source: 'fallback' };
    },
  };
}
