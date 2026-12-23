import { scopeExternalIds } from '@modules/transaction/helpers/statement-external-id';
import type { OfxTransaction } from '@modules/transaction/transaction.types';

const ACCOUNT = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const LEGACY = 'inter-pdf:2026-09-01:1290:Uber:1';
const QUALIFIED = `${LEGACY}#${ACCOUNT}`;

const rowOf = (externalId: string): OfxTransaction => ({
  externalId,
  type: 'expense',
  amount: 1290,
  date: new Date('2026-09-01T03:00:00Z'),
  title: 'Uber',
});
const idsOf = (rows: OfxTransaction[]) => rows.map((row) => row.externalId);

describe('scopeExternalIds', () => {
  it('keeps the id when no other account holds it', () => {
    const scoped = scopeExternalIds([rowOf(LEGACY)], ACCOUNT, new Map(), new Set());

    expect(idsOf(scoped)).toEqual([LEGACY]);
  });

  it('keeps the id already stored on this account, so an old import is still recognized', () => {
    const owners = new Map([[LEGACY, ACCOUNT]]);

    expect(idsOf(scopeExternalIds([rowOf(LEGACY)], ACCOUNT, owners, new Set()))).toEqual([LEGACY]);
  });

  it('qualifies the id with the account when another account holds it', () => {
    const owners = new Map([[LEGACY, OTHER]]);

    expect(idsOf(scopeExternalIds([rowOf(LEGACY)], ACCOUNT, owners, new Set()))).toEqual([
      QUALIFIED,
    ]);
  });

  it('recognizes the qualified id this account stored before', () => {
    const owners = new Map([
      [LEGACY, OTHER],
      [QUALIFIED, ACCOUNT],
    ]);

    expect(idsOf(scopeExternalIds([rowOf(LEGACY)], ACCOUNT, owners, new Set()))).toEqual([
      QUALIFIED,
    ]);
  });

  it('keeps the id found as a transfer or bill payment line', () => {
    const elsewhere = new Set([LEGACY]);

    expect(idsOf(scopeExternalIds([rowOf(LEGACY)], ACCOUNT, new Map(), elsewhere))).toEqual([
      LEGACY,
    ]);
  });

  it('keeps the qualified id within 200 characters and distinct per account', () => {
    const long = `inter-pdf:${'a'.repeat(190)}`;
    const owners = new Map([[long, OTHER]]);

    const mine = scopeExternalIds([rowOf(long)], ACCOUNT, owners, new Set())[0]!.externalId;
    const theirs = scopeExternalIds([rowOf(long)], OTHER, new Map([[long, ACCOUNT]]), new Set())[0]!
      .externalId;

    expect(mine.length).toBeLessThanOrEqual(200);
    expect(mine.startsWith('inter-pdf:')).toBe(true);
    expect(mine).not.toBe(theirs);
  });
});
