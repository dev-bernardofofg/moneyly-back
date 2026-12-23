export interface ICardLockRepository {
  withLock<T>(accountId: string, work: () => Promise<T>): Promise<T>;
}
