import { NotFoundError } from '@core/errors';
import { validateActiveAccount } from '@modules/account/validations/account.validation';
import { financialPeriodService } from '@modules/financial-period';
import { transferRepository } from '@modules/transfer/repositories/transfer.repository';
import {
  createTransferUseCase,
  deleteTransferUseCase,
  listTransfersUseCase,
} from '@modules/transfer/use-cases/transfer.use-cases';

jest.mock('@modules/account/validations/account.validation');
jest.mock('@modules/financial-period', () => ({
  financialPeriodService: { getPeriodById: jest.fn(), ensureCurrentPeriodExists: jest.fn() },
}));
jest.mock('@modules/transfer/repositories/transfer.repository');

const mockedAccount = validateActiveAccount as jest.Mock;
const mockedPeriods = financialPeriodService as jest.Mocked<typeof financialPeriodService>;
const repo = transferRepository as jest.Mocked<typeof transferRepository>;

const USER = '11111111-1111-1111-1111-111111111111';
const FROM = '22222222-2222-2222-2222-222222222222';
const TO = '33333333-3333-3333-3333-333333333333';

const input = (overrides: Record<string, unknown> = {}) => ({
  fromAccountId: FROM,
  toAccountId: TO,
  amount: 5000,
  date: '2026-01-10',
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockedAccount.mockResolvedValue({ id: FROM, type: 'checking' });
  repo.createOnce.mockResolvedValue({ id: 'transfer-1' } as never);
});

describe('createTransferUseCase', () => {
  it('creates the transfer with a null description by default', async () => {
    await createTransferUseCase(USER, input());

    expect(repo.createOnce).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER,
        fromAccountId: FROM,
        toAccountId: TO,
        amount: 5000,
        description: null,
      })
    );
  });

  it('keeps the description when given', async () => {
    await createTransferUseCase(USER, input({ description: 'Reserva' }));

    expect(repo.createOnce).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Reserva' })
    );
  });

  it('returns the stored transfer, without validating again, when the key was already used', async () => {
    repo.findByIdempotencyKey.mockResolvedValue({ id: 'stored' } as never);

    const result = await createTransferUseCase(USER, input({ idempotencyKey: 'key-1' }));

    expect(result).toEqual({ id: 'stored' });
    expect(repo.findByIdempotencyKey).toHaveBeenCalledWith(USER, 'key-1');
    expect(mockedAccount).not.toHaveBeenCalled();
    expect(repo.createOnce).not.toHaveBeenCalled();
  });

  it('does not look the key up when none is sent', async () => {
    await createTransferUseCase(USER, input());

    expect(repo.findByIdempotencyKey).not.toHaveBeenCalled();
  });

  it('reads the winner when another request with the same key inserts first', async () => {
    repo.findByIdempotencyKey
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'winner' } as never);
    repo.createOnce.mockResolvedValue(null);

    const result = await createTransferUseCase(USER, input({ idempotencyKey: 'key-2' }));

    expect(result).toEqual({ id: 'winner' });
  });

  it('refuses a credit card on either side', async () => {
    mockedAccount.mockResolvedValueOnce({ id: FROM, type: 'checking' });
    mockedAccount.mockResolvedValueOnce({ id: TO, type: 'credit_card' });

    await expect(createTransferUseCase(USER, input())).rejects.toThrow(
      'Transferência é só entre contas correntes e caixinhas'
    );
    expect(repo.createOnce).not.toHaveBeenCalled();
  });

  it('refuses a date in the future', async () => {
    await expect(createTransferUseCase(USER, input({ date: '2999-01-01' }))).rejects.toThrow(
      'A data não pode ser no futuro.'
    );
    expect(repo.createOnce).not.toHaveBeenCalled();
  });

  it('propagates a missing account', async () => {
    mockedAccount.mockRejectedValue(new NotFoundError('Conta não encontrada'));

    await expect(createTransferUseCase(USER, input())).rejects.toThrow('Conta não encontrada');
  });
});

describe('listTransfersUseCase', () => {
  const period = { startDate: new Date('2026-01-01'), endDate: new Date('2026-02-01') };

  it('lists the current period when none is given', async () => {
    mockedPeriods.ensureCurrentPeriodExists.mockResolvedValue(period as never);

    await listTransfersUseCase(USER);

    expect(repo.findInRange).toHaveBeenCalledWith(USER, period.startDate, period.endDate);
  });

  it('lists the requested period', async () => {
    mockedPeriods.getPeriodById.mockResolvedValue(period as never);

    await listTransfersUseCase(USER, 'period-1');

    expect(mockedPeriods.getPeriodById).toHaveBeenCalledWith('period-1', USER);
    expect(repo.findInRange).toHaveBeenCalledWith(USER, period.startDate, period.endDate);
  });

  it('fails when the period does not exist', async () => {
    mockedPeriods.getPeriodById.mockResolvedValue(null as never);

    await expect(listTransfersUseCase(USER, 'missing')).rejects.toThrow('Período não encontrado');
  });
});

describe('deleteTransferUseCase', () => {
  it('deletes a transfer of the user', async () => {
    repo.delete.mockResolvedValue(true as never);

    await expect(deleteTransferUseCase('t1', USER)).resolves.toBeUndefined();
    expect(repo.delete).toHaveBeenCalledWith('t1', USER);
  });

  it('fails when nothing was removed', async () => {
    repo.delete.mockResolvedValue(false as never);

    await expect(deleteTransferUseCase('t1', USER)).rejects.toThrow('Transferência não encontrada');
  });
});
