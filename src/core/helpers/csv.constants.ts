// Planilhas interpretam célula que começa com estes caracteres como fórmula.
export const CSV_FORMULA_TRIGGERS: readonly string[] = ['=', '+', '-', '@', '\t', '\r'];

export const CSV_SEPARATOR = ';';
export const CSV_LINE_BREAK = '\r\n';

// Sem o BOM o Excel abre o arquivo em ANSI e quebra os acentos.
export const CSV_BOM = '\uFEFF';
