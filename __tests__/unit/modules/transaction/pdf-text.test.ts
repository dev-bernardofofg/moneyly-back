import { BadRequestError } from '@core/errors';
import { extractPdfText } from '@modules/transaction/helpers/pdf-text';
import { IMPORT_MAX_PDF_PAGES } from '@modules/transaction/transaction.constants';

const mockParser = { getText: jest.fn(), destroy: jest.fn() };

jest.mock('pdf-parse', () => ({ PDFParse: jest.fn(() => mockParser) }));

describe('extractPdfText', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParser.destroy.mockResolvedValue(undefined);
  });

  it('reads only the first pages the product accepts', async () => {
    mockParser.getText.mockResolvedValue({ text: 'fatura', total: 3 });

    await expect(extractPdfText(new Uint8Array([1]))).resolves.toBe('fatura');

    expect(mockParser.getText).toHaveBeenCalledWith({ first: IMPORT_MAX_PDF_PAGES });
  });

  it('refuses a PDF with more pages than the limit instead of reading part of it', async () => {
    mockParser.getText.mockResolvedValue({ text: 'parte', total: IMPORT_MAX_PDF_PAGES + 1 });

    await expect(extractPdfText(new Uint8Array([1]))).rejects.toBeInstanceOf(BadRequestError);
    expect(mockParser.destroy).toHaveBeenCalled();
  });
});
