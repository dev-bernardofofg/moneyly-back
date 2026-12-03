import { spMidnight } from '@core/helpers/dates';
import type { DatedRow, OfxStatement, OfxTransaction } from '../transaction.types';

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
  return spMidnight(`${match[1]}-${match[2]}-${match[3]}`);
};

// Alguns bancos exportam "1.234,56" ou "-12,34".
const parseOfxAmount = (raw: string): number => {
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

  for (const block of blocks) {
    const fitId = readTag(block, 'FITID');
    const rawDate = readTag(block, 'DTPOSTED');
    const rawAmount = readTag(block, 'TRNAMT');
    let title = readTag(block, 'MEMO');
    if (title === undefined) title = readTag(block, 'NAME');
    if (!fitId || !rawDate || !rawAmount || !title) continue;

    const date = parseOfxDate(rawDate);
    const amount = parseOfxAmount(rawAmount);
    if (!date || !Number.isFinite(amount) || amount === 0) continue;

    transactions.push({
      externalId: `${accountKey}:${fitId}`,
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

  return { accountKey, from, through, transactions };
}
