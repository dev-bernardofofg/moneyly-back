import { assertTransferLink } from '@modules/transaction/use-cases/import-transfers.use-case';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';

jest.mock('@modules/transfer/repositories/transfer.repository');

const ACCOUNT = { id: 'checking', type: 'checking' } as never;
const stored = (extra: object = {}) => ({
  id: 'transfer',
  fromAccountId: 'checking',
  toAccountId: 'other',
  amount: 2000,
  ...extra,
});
const row = { duplicateOf: 'transfer', type: 'expense' as const, amount: 2000 };
const link = (transfer: object | null, line: object = {}) => {
  jest.mocked(transferRepository.findByIdAndUserId).mockResolvedValue(transfer as never);
  return assertTransferLink('user', ACCOUNT, { ...row, ...line });
};

describe('assertTransferLink', () => {
  it('accepts the sent and the received side of this account', async () => {
    await expect(link(stored())).resolves.toBeUndefined();
    await expect(
      link(stored({ fromAccountId: 'other', toAccountId: 'checking' }), { type: 'income' })
    ).resolves.toBeUndefined();
    expect(transferRepository.findByIdAndUserId).toHaveBeenCalledWith('transfer', 'user');
  });

  it.each([
    ['is missing or belongs to another user', null, {}],
    ['goes the other way', stored(), { type: 'income' }],
    ['is between other accounts', stored({ fromAccountId: 'third' }), {}],
    ['has another amount', stored({ amount: 2001 }), {}],
  ])('refuses a transfer that %s', async (_case, transfer, line) => {
    await expect(link(transfer, line)).rejects.toThrow('não pertence a esta conta');
  });
});
