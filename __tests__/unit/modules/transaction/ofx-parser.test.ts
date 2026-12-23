import { spMidnight } from '@core/helpers/dates';
import { decodeOfxFile, parseOfx } from '@modules/transaction/helpers/ofx-parser';

const SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM>
<BANKID>0260
<ACCTID>12345-6
</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261005000000[-3:BRT]
<TRNAMT>-45.90
<FITID>abc-1
<MEMO>Padaria Pão &amp; Cia
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261006
<TRNAMT>1.234,56
<FITID>abc-2
<NAME>Salário
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261007
<TRNAMT>-10.00
<MEMO>Sem FITID
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

const XML = `<?xml version="1.0"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
<CCACCTFROM><ACCTID>9999</ACCTID></CCACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261010120000</DTPOSTED><TRNAMT>-99.00</TRNAMT><FITID>cc-1</FITID><MEMO>Streaming</MEMO></STMTTRN>
</BANKTRANLIST>
</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;

describe('decodeOfxFile', () => {
  it('decodes UTF-8 files', () => {
    expect(decodeOfxFile(Buffer.from('Pão', 'utf8'))).toBe('Pão');
  });

  it('falls back to windows-1252 when bytes are not valid UTF-8', () => {
    expect(decodeOfxFile(Buffer.from([0x50, 0xe3, 0x6f]))).toBe('Pão');
  });
});

describe('parseOfx', () => {
  it('parses SGML bank statements without closing tags', () => {
    const { accountKey, transactions } = parseOfx(SGML);

    expect(accountKey).toBe('0260:12345-6');
    expect(transactions).toEqual([
      {
        externalId: '0260:12345-6:abc-1',
        type: 'expense',
        amount: 4590,
        date: spMidnight('2026-10-05'),
        title: 'Padaria Pão & Cia',
      },
      {
        externalId: '0260:12345-6:abc-2',
        type: 'income',
        amount: 123456,
        date: spMidnight('2026-10-06'),
        title: 'Salário',
      },
    ]);
  });

  it('parses XML credit card statements without a bank id', () => {
    const { transactions } = parseOfx(XML);

    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({
      externalId: 'card:9999:cc-1',
      type: 'expense',
      amount: 9900,
      title: 'Streaming',
    });
  });

  it('uses DTEND as the coverage end, even after the last row', () => {
    const content = SGML.replace(
      '<BANKTRANLIST>',
      '<BANKTRANLIST>\n<DTSTART>20261001\n<DTEND>20261031120000[-3:BRT]'
    );

    expect(parseOfx(content).through).toEqual(spMidnight('2026-10-31'));
  });

  it('uses DTSTART as the coverage start, even before the first row', () => {
    const content = SGML.replace(
      '<BANKTRANLIST>',
      '<BANKTRANLIST>\n<DTSTART>20261001\n<DTEND>20261031120000[-3:BRT]'
    );

    expect(parseOfx(content).from).toEqual(spMidnight('2026-10-01'));
  });

  it('falls back to the earliest row date when DTSTART is missing', () => {
    expect(parseOfx(SGML).from).toEqual(spMidnight('2026-10-05'));
  });

  it('leaves the start undefined without DTSTART and without rows', () => {
    const empty = '<OFX><BANKTRANLIST><DTEND>20261031</BANKTRANLIST></OFX>';

    expect(parseOfx(empty).from).toBeUndefined();
  });

  it('drops a start that falls after the coverage end', () => {
    const endBeforeRows = SGML.replace('<BANKTRANLIST>', '<BANKTRANLIST>\n<DTEND>20261001');
    const startAfterEnd = SGML.replace(
      '<BANKTRANLIST>',
      '<BANKTRANLIST>\n<DTSTART>20261020\n<DTEND>20261010'
    );

    expect(parseOfx(endBeforeRows).from).toBeUndefined();
    expect(parseOfx(startAfterEnd).from).toBeUndefined();
  });

  it('falls back to the latest row date when DTEND is missing', () => {
    expect(parseOfx(SGML).through).toEqual(spMidnight('2026-10-06'));
  });

  it('keeps DTEND as coverage for a statement without rows', () => {
    const empty = `<OFX><BANKACCTFROM><BANKID>0260<ACCTID>1</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261001
<DTEND>20261031
</BANKTRANLIST></OFX>`;

    const { transactions, through } = parseOfx(empty);

    expect(transactions).toEqual([]);
    expect(through).toEqual(spMidnight('2026-10-31'));
  });

  it('leaves coverage undefined when there is neither DTEND nor rows', () => {
    const empty = '<OFX><BANKACCTFROM><BANKID>0260<ACCTID>1</BANKACCTFROM></OFX>';

    expect(parseOfx(empty).through).toBeUndefined();
  });

  it('rejects content that is not OFX', () => {
    expect(() => parseOfx('data;valor\n2026-10-01;10')).toThrow();
  });
});

describe('parseOfx unsafe rows', () => {
  const withRow = (amount: string, fitId = 'x-1') =>
    `<OFX><BANKID>1<ACCTID>2<STMTTRN><DTPOSTED>20261005<TRNAMT>${amount}<FITID>${fitId}<MEMO>Loja
<STMTTRN><DTPOSTED>20261006<TRNAMT>-5.00<FITID>ok<MEMO>Boa
</BANKTRANLIST></OFX>`;

  it.each(['1e30', '-0x1F', 'NaN', '--5', '1.2.3', '12abc'])(
    'skips only the row with amount %s and counts it',
    (amount) => {
      const { transactions, discarded } = parseOfx(withRow(amount));

      expect(transactions.map((row) => row.externalId)).toEqual(['1:2:ok']);
      expect(discarded).toBe(1);
    }
  );

  it.each([
    ['+10.50', 1050],
    ['-1.234,56', 123456],
    ['1234.5', 123450],
  ])('still reads amount %s', (amount, cents) => {
    expect(parseOfx(withRow(amount)).transactions[0]!.amount).toBe(cents);
  });

  it('removes control characters from the title', () => {
    const { transactions } = parseOfx(withRow('-1.00').replace('Loja', 'Lo\u0000ja\u0007'));

    expect(transactions[0]!.title).toBe('Loja');
  });
});

describe('parseOfx impossible dates', () => {
  const withDate = (posted: string, tail = '') =>
    `<OFX><BANKID>1<ACCTID>2${tail}<STMTTRN><DTPOSTED>${posted}<TRNAMT>-5.00<FITID>a<MEMO>Loja
<STMTTRN><DTPOSTED>20261006<TRNAMT>-5.00<FITID>ok<MEMO>Boa
</BANKTRANLIST></OFX>`;

  it.each(['20240231', '20241399', '20260000'])(
    'skips only the row posted on %s and counts it',
    (posted) => {
      const { transactions, discarded } = parseOfx(withDate(posted));

      expect(transactions.map((row) => row.externalId)).toEqual(['1:2:ok']);
      expect(discarded).toBe(1);
    }
  );

  it('ignores an impossible DTEND and DTSTART and falls back to the rows', () => {
    const { through, from } = parseOfx(withDate('20261005', '<DTSTART>20261301<DTEND>20260230'));

    expect(through).toEqual(spMidnight('2026-10-06'));
    expect(from).toEqual(spMidnight('2026-10-05'));
  });
});

describe('parseOfx ambiguous files', () => {
  const block = (fitId: string, memo: string) =>
    `<STMTTRN><DTPOSTED>20261005<TRNAMT>-5.00<FITID>${fitId}<MEMO>${memo}`;

  it('keeps a repeated FITID as a distinct row instead of dropping it silently', () => {
    const { transactions } = parseOfx(
      `<OFX><BANKID>1<ACCTID>2<STMTRS>${block('same', 'Primeira')}${block('same', 'Segunda')}</STMTRS></OFX>`
    );

    expect(transactions.map((row) => row.externalId)).toEqual(['1:2:same', '1:2:same#2']);
  });

  it('refuses a file with more than one account statement', () => {
    const twice = `<OFX><STMTRS><ACCTID>1${block('a', 'A')}</STMTRS><STMTRS><ACCTID>2${block('b', 'B')}</STMTRS></OFX>`;

    expect(() => parseOfx(twice)).toThrow('mais de uma conta');
  });

  it('refuses a file mixing bank and card statements', () => {
    const mixed = `<OFX><STMTRS><ACCTID>1${block('a', 'A')}</STMTRS><CCSTMTRS><ACCTID>2${block('b', 'B')}</CCSTMTRS></OFX>`;

    expect(() => parseOfx(mixed)).toThrow('mais de uma conta');
  });
});
