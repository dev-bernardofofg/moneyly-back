import { spMidnight } from '@core/helpers/dates';
import type { DatedRow, OfxStatement, OfxTransaction } from '../transaction.types';
import { removeControlChars } from './control-chars';
import { nextOccurrenceOrder } from './occurrence-order';

// Mensagem pronta para o usuário: o arquivo é válido, mas o app não sabe separar as contas.
export class OfxParseError extends Error {}

// OFX 1.x (SGML) dos bancos brasileiros não fecha tags folha (<TRNAMT>-10.00), e o 2.x
// (XML) fecha. Ler o valor até o próximo "<" ou quebra de linha cobre os dois.
const readTag = (block: string, tag: string): string | undefined => {
  const match = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'));
  const value = match?.[1]
    ?.trim()
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  return value ? value : undefined;
};

// DTPOSTED: YYYYMMDD[HHMMSS[.XXX]][[-3:BRT]] — só o dia importa (contrato: meia-noite SP).
const parseOfxDate = (raw: string): Date | undefined => {
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!match) return undefined;
  // Dia inexistente (20240231) vira Invalid Date, que é truthy e quebraria quem usa a data.
  const date = spMidnight(`${match[1]}-${match[2]}-${match[3]}`);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
};

// Alguns bancos exportam "1.234,56" ou "-12,34". Fora dessa forma (notação científica, hexadecimal,
// texto no meio) o valor é recusado: Number() aceitaria "1e30" e "0x1F".
const OFX_AMOUNT = /^[+-]?(?:\d{1,3}(?:\.\d{3})+,\d+|\d+(?:[.,]\d+)?)$/;
const parseOfxAmount = (raw: string): number => {
  if (!OFX_AMOUNT.test(raw)) return Number.NaN;
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
  return Number(normalized);
};

export const earliestDate = (rows: DatedRow[]): Date | undefined =>
  rows.length > 0 ? new Date(Math.min(...rows.map((row) => row.date.getTime()))) : undefined;

// Bancos brasileiros exportam em UTF-8 ou em windows-1252 (CHARSET:1252) sem padrão;
// UTF-8 estrito falha nos bytes de acento do 1252, e aí o 1252 é o certo.
export function decodeOfxFile(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function parseOfx(content: string): OfxStatement {
  if (!/<OFX>/i.test(content)) throw new Error('Arquivo não é um extrato OFX');
  // A conta vem da primeira ACCTID: lançamentos de uma segunda conta cairiam na primeira.
  if ((content.match(/<(?:CC)?STMTRS>/gi) || []).length > 1) {
    throw new OfxParseError(
      'O arquivo tem mais de uma conta. Exporte o extrato de uma conta por vez.'
    );
  }

  let bankId = 'card';
  const rawBankId = readTag(content, 'BANKID');
  if (rawBankId !== undefined) bankId = rawBankId;
  let accountId = 'unknown';
  const rawAccountId = readTag(content, 'ACCTID');
  if (rawAccountId !== undefined) accountId = rawAccountId;
  const accountKey = `${bankId}:${accountId}`;

  let blocks: string[] = [];
  const matchedBlocks = content.match(/<STMTTRN>[\s\S]*?(?=<STMTTRN>|<\/BANKTRANLIST>|$)/gi);
  if (matchedBlocks) blocks = matchedBlocks;
  const transactions: OfxTransaction[] = [];
  const occurrences = new Map<string, number>();
  let discarded = 0;

  for (const block of blocks) {
    const fitId = readTag(block, 'FITID');
    const rawDate = readTag(block, 'DTPOSTED');
    const rawAmount = readTag(block, 'TRNAMT');
    let title = readTag(block, 'MEMO');
    if (title === undefined) title = readTag(block, 'NAME');
    if (title !== undefined) title = removeControlChars(title).trim();
    if (!fitId || !rawDate || !rawAmount || !title) {
      discarded++;
      continue;
    }

    const date = parseOfxDate(rawDate);
    const amount = parseOfxAmount(rawAmount);
    if (!date || !Number.isFinite(amount) || amount === 0) {
      discarded++;
      continue;
    }

    // FITID repetido no arquivo: a 1ª ocorrência mantém o id de sempre, e as outras ganham ordem.
    const order = nextOccurrenceOrder(occurrences, fitId);
    let externalId = `${accountKey}:${fitId}`;
    if (order > 1) externalId += `#${order}`;
    transactions.push({
      externalId,
      type: amount < 0 ? 'expense' : 'income',
      // OFX traz reais com ponto; a API trabalha em centavos.
      amount: Math.round(Math.abs(amount) * 100),
      date,
      title: title.slice(0, 100),
    });
  }

  const dtEnd = readTag(content, 'DTEND');
  const throughFromEnd = dtEnd ? parseOfxDate(dtEnd) : undefined;
  const latestRow = transactions.reduce<Date | undefined>(
    (latest, row) => (!latest || row.date > latest ? row.date : latest),
    undefined
  );
  let through = latestRow;
  if (throughFromEnd !== undefined) through = throughFromEnd;

  const dtStart = readTag(content, 'DTSTART');
  let start = earliestDate(transactions);
  if (dtStart) {
    const parsedStart = parseOfxDate(dtStart);
    if (parsedStart !== undefined) start = parsedStart;
  }
  // Início depois do fim (DTEND antes dos lançamentos, arquivo malformado) faria a confirmação
  // recusar o arquivo inteiro por um campo que só serve para exibição.
  const from = start && through && start > through ? undefined : start;

  return { accountKey, from, through, transactions, discarded };
}
