import { isWithinYearsOfToday, spMidnight } from '@core/helpers/dates';
import {
  BUSINESS_DATE_MAX_FUTURE_YEARS,
  BUSINESS_DATE_MAX_PAST_YEARS,
  BUSINESS_DATE_WINDOW_MESSAGE,
} from '@core/helpers/dates.constants';
import { z } from 'zod';
import {
  IMPORT_MAX_AMOUNT,
  IMPORT_MAX_EXTERNAL_ID,
  IMPORT_MAX_FILE_BASE64_LENGTH,
  IMPORT_MAX_ITEMS,
  IMPORT_MAX_TITLE,
} from '../transaction.constants';

// base64url: o sanitizeData global mexe em strings do body, o que corromperia o OFX em texto puro.
export const previewImportSchema = z.object({
  file: z
    .string({ required_error: 'O arquivo OFX é obrigatório.' })
    .min(1, 'O arquivo OFX está vazio.')
    .max(IMPORT_MAX_FILE_BASE64_LENGTH, 'O arquivo pode ter no máximo 3 MB.')
    .regex(/^[A-Za-z0-9_-]+$/, 'O arquivo deve ser enviado em base64url sem padding.'),
  // Conta do extrato: permite casar transferência com a outra ponta já lançada.
  accountId: z.string().uuid('O ID da conta deve ser um UUID válido.').optional(),
});

const isoDay = z
  .string()
  .datetime({ message: 'A data deve estar no formato ISO 8601.' })
  .refine(
    (value) =>
      isWithinYearsOfToday(value, BUSINESS_DATE_MAX_PAST_YEARS, BUSINESS_DATE_MAX_FUTURE_YEARS),
    BUSINESS_DATE_WINDOW_MESSAGE
  )
  .transform((value) => spMidnight(new Date(value)));

export const confirmImportSchema = z
  .object({
    accountId: z
      .string({ required_error: 'Escolha a conta ou o cartão do extrato.' })
      .uuid('O ID da conta deve ser um UUID válido.'),
    items: z
      .array(
        z
          .object({
            externalId: z.string().min(1).max(IMPORT_MAX_EXTERNAL_ID),
            type: z.enum(['income', 'expense']),
            title: z.string().min(1).max(IMPORT_MAX_TITLE),
            amount: z.number().int().positive().max(IMPORT_MAX_AMOUNT),
            // Contrato: dia-semântica → meia-noite SP.
            date: isoDay,
            categoryId: z.string().uuid('O ID da categoria deve ser um UUID válido.').optional(),
            // Transação da outra conta que é a outra ponta: as duas viram uma transferência.
            transferOf: z.string().uuid('O ID da transação deve ser um UUID válido.').optional(),
            // Lançamento ou transferência já existente nesta conta: confirmar liga a linha a ele em vez de criar.
            duplicateOf: z.string().uuid('O ID do lançamento deve ser um UUID válido.').optional(),
            // Caixinha que recebe ou devolve o valor: a linha vira transferência, não transação.
            savingsAccountId: z
              .string()
              .uuid('O ID da caixinha deve ser um UUID válido.')
              .optional(),
            // Recorrência de salário que esta entrada paga: ela conta no período da ocorrência.
            recurringTransactionId: z
              .string()
              .uuid('O ID da recorrência deve ser um UUID válido.')
              .optional(),
          })
          .refine(
            (item) =>
              item.transferOf || item.duplicateOf || item.savingsAccountId || item.categoryId,
            {
              message: 'Escolha a categoria da transação.',
              path: ['categoryId'],
            }
          )
      )
      .max(IMPORT_MAX_ITEMS, `Importe no máximo ${IMPORT_MAX_ITEMS} transações por vez.`),
    // Devolvidos pela prévia: a chave liga o arquivo à conta e through marca até onde ele cobre.
    accountKey: z.string().min(1).max(IMPORT_MAX_EXTERNAL_ID),
    // Ausente em fatura e em cliente antigo em cache: o início do último arquivo fica desconhecido.
    from: isoDay.nullable().optional(),
    through: isoDay,
    // Fatura em PDF: vencimento lido do arquivo; no cartão, todas as linhas vão para ele.
    billDueDate: isoDay.optional(),
    // Total da fatura no arquivo: com saldo da anterior ele passa da soma das compras.
    billTotal: z.number().int().nonnegative().max(IMPORT_MAX_AMOUNT).optional(),
    // Linhas "pagamento de fatura" do extrato: marcam a fatura e, na conta corrente, saem do saldo.
    billPayments: z
      .array(
        z.object({
          externalId: z.string().min(1).max(IMPORT_MAX_EXTERNAL_ID),
          type: z.enum(['income', 'expense']),
          amount: z.number().int().positive().max(IMPORT_MAX_AMOUNT),
          date: isoDay,
        })
      )
      .max(IMPORT_MAX_ITEMS)
      .default([]),
  })
  .refine(({ from, through }) => !from || from.getTime() <= through.getTime(), {
    message: 'O início do período não pode ser depois do fim.',
    path: ['from'],
  });
