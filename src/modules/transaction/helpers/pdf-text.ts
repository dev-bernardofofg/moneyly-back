import { BadRequestError } from '@core/errors';
import { IMPORT_MAX_PDF_PAGES } from '../transaction.constants';

export const isPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  // Carregar só aqui: pdf-parse exige DOMMatrix ao ser importado e derrubaria a função inteira
  // no boot onde não houver canvas/polyfill.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PDFParse } = require('pdf-parse') as typeof import('pdf-parse');
  const parser = new PDFParse({ data: bytes });
  try {
    // `first` limita o trabalho do pdf.js; `total` é o tamanho real, para não ler só uma parte em silêncio.
    const result = await parser.getText({ first: IMPORT_MAX_PDF_PAGES });
    if (result.total > IMPORT_MAX_PDF_PAGES) {
      throw new BadRequestError(
        `O PDF tem ${result.total} páginas e o limite é ${IMPORT_MAX_PDF_PAGES}. Exporte um período menor.`
      );
    }
    return result.text;
  } finally {
    await parser.destroy();
  }
}
