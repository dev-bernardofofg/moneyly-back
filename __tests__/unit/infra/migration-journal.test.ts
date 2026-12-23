import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIGRATIONS_DIR } from '@infra/db/migration-journal.constant';
import {
  describeMigrationStatus,
  findOutOfOrderEntries,
  findPendingMigrations,
  readMigrationJournal,
} from '@infra/db/migration-journal.util';

// Última migration registrada em produção (checado em 2026-12-22): a 0022.
const PRODUCTION_LAST_TAG = '0022_card_open_bills';

// Hash do conteúdo de 0000 a 0024, já aplicadas em produção: editar uma delas muda o hash que o baseline registra.
const LAST_APPLIED_TAG = '0024_period_expected_end';
const APPLIED_MIGRATION_HASHES: Record<string, string> = {
  '0000_smiling_shadow_king': '11680281ca462bdfd07106a12781673368116c566c9a1db17cee4e594d2747ac',
  '0001_little_captain_cross': 'ea76bbd9f2d8eb95f5aebe69c45ad83550c48b5223b20370195eeac5c1e015fa',
  '0002_lowly_joshua_kane': '786e73f165a9b47797db6c54c4cb43f7c282e983c5b2c3a4f773e6511870d167',
  '0003_abnormal_aqueduct': 'c856cd5c3fd9823a95af99b64241c5451605bdbbdb5e9f13dfefd583e8042c7d',
  '0004_happy_veda': '8201e7899fef2280dd3c9badd93b4f024171e67b33ff1581597e70dfba199ab3',
  '0005_secret_newton_destine': '14990be27de4e554a7e2f26f00886d7c40a796e9c9c69d7aa2b217a1d664d7e3',
  '0006_overtime_month_year': '9db0c487e430e8a8a2d1347473a6d112c02b99a52a15f2503bcf45d130472a1d',
  '0007_dedup_financial_periods':
    '1543f29693cce448a695a9d8b4b04c813ed1941e5725b4cc04d1360fec3add5e',
  '0008_device_registrations': 'a6bca6313eb839873b39387b8cfea7a374762b478829500c8e90d3420aa13350',
  '0009_transaction_external_id':
    '1fdf00f3e531de01769fa43158c17eda1402aee6444a5de936513caec47abd0e',
  '0010_accounts': 'f646f90fe6fc3714d142bf9707fbdff1ef2dc986bb7704db0849b9bb72be8939',
  '0011_account_opening_balance':
    '481b0068d8190e1eb5f5c18813a5cf9be56ddccc4c114155214a673a10c28729',
  '0012_money_in_cents': '3ec350ecdd8f0e145ffcee7e9c449cf2356b24a998cebdb39fbce952849525b1',
  '0013_recurring_account': '017935d90d886a167203cc94784d9ff9a6f3e382a2b15cd58c650cb2926cb5e5',
  '0014_card_bill_payments': 'c5ae7e4388e6869faf9b3d546f5a13e87aae969351f0765af5c1468e36983c8d',
  '0015_card_credit_limit': '1dc7b0791114b8b8a62d766ef6b3f1bb94027c0a30f6aaa9fc9b1b9190524833',
  '0016_transfers': '3e466b378dc4273fee468ebfb88d2d65e9b513273b6a8d44a8c6e703d470c108',
  '0017_drop_users_monthly_income':
    '75b1176abd55898146aba53ad5e4d9ce512fa5a2358186e501c7e9bc55a03bef',
  '0018_account_statement_coverage':
    '55188d606e47d58502894d463e95bd6c33c0c2b26f8cba0f02eb7f7ed98b435f',
  '0019_bill_payment_outflows': 'edcc94e91840bf7372d4cc7122463edfbfb432b0d0ada42870d7cbe7ff5c42c1',
  '0020_account_last_import': '8fd6f502022a6df95b99aacbcbb863b996d3c92dc8ee9989aaeb144e1352b550',
  '0021_savings_cdi': 'd4b8156856a6f42fdd8ffd79553ac925f51776d67af107c34f89b59610dceb77',
  '0022_card_open_bills': '336517ac1e8fad618ade8a32fd4cce26e14c54f835582616a745c3f5b65802a0',
  '0023_transaction_bill_due_date':
    '2a5cbfe41e301645b25a418e9057ddc21c977673229e6d92e2857826595ddac3',
  '0024_period_expected_end': 'df45c12303dae36c45ede7cd68fb3f7fa0e14af2fe4aae3953a21188c816b06d',
};

describe('migration journal', () => {
  const { entries } = readMigrationJournal();

  it('has a strictly increasing "when", because the migrator only compares with the last applied one', () => {
    expect(findOutOfOrderEntries(entries)).toEqual([]);
  });

  it('flags an entry whose "when" is not greater than the previous one', () => {
    const broken = [
      { tag: '0000_a', when: 100 },
      { tag: '0001_b', when: 50 },
      { tag: '0002_c', when: 200 },
    ];

    expect(findOutOfOrderEntries(broken)).toEqual(['0001_b']);
  });

  it('has an .sql file for every entry and an entry for every .sql file', () => {
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => name.replace(/\.sql$/, ''))
      .sort();

    expect(entries.map((entry) => entry.tag).sort()).toEqual(files);
    entries.forEach((entry) => {
      expect(existsSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`))).toBe(true);
    });
  });

  it('numbers the migration files in the same order as the journal', () => {
    const prefixes = entries.map((entry) => Number(entry.tag.slice(0, 4)));

    expect(prefixes).toEqual([...prefixes].sort((a, b) => a - b));
  });

  it('applies every migration after the last applied one, skipping none', () => {
    entries.forEach((applied, index) => {
      const pending = findPendingMigrations(entries, applied.when).map((entry) => entry.tag);

      expect(pending).toEqual(entries.slice(index + 1).map((entry) => entry.tag));
    });
  });

  it('applies the whole journal to an empty database', () => {
    expect(findPendingMigrations(entries, null)).toEqual(entries);
  });

  it('leaves production (last recorded 0022) with only the migrations after 0022', () => {
    const last = entries.find((entry) => entry.tag === PRODUCTION_LAST_TAG)!;

    const pending = findPendingMigrations(entries, last.when).map((entry) => entry.tag);

    expect(pending[0]).toBe('0023_transaction_bill_due_date');
    expect(pending.every((tag) => tag > PRODUCTION_LAST_TAG)).toBe(true);
  });

  it('keeps the content of every migration already applied in production unchanged', () => {
    const hashes: Record<string, string> = {};
    entries
      .filter((entry) => entry.tag <= LAST_APPLIED_TAG)
      .forEach((entry) => {
        const sql = readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf-8');
        hashes[entry.tag] = createHash('sha256').update(sql).digest('hex');
      });

    expect(hashes).toEqual(APPLIED_MIGRATION_HASHES);
  });

  it('reproduces the production state of 2026-12-22: db:migrate applies only what comes after 0022', () => {
    const hashByTag: Record<string, string> = {};
    entries.forEach((entry) => {
      const sql = readFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), 'utf-8');
      hashByTag[entry.tag] = createHash('sha256').update(sql).digest('hex');
    });
    // Linhas até a 0022, sem a 0005; a 0006 e a 0007 entraram à mão, com qualquer created_at.
    const records = entries
      .filter((entry) => entry.tag <= PRODUCTION_LAST_TAG && !entry.tag.startsWith('0005'))
      .map((entry) => ({ hash: hashByTag[entry.tag]!, createdAt: entry.when }));

    const status = describeMigrationStatus(entries, hashByTag, records);

    expect(status.pending.map((entry) => entry.tag)).toEqual(
      entries.filter((entry) => entry.tag > PRODUCTION_LAST_TAG).map((entry) => entry.tag)
    );
    expect(status.pending[0]!.tag).toBe('0023_transaction_bill_due_date');
    expect(status.skipped.map((entry) => entry.tag)).toEqual(['0005_secret_newton_destine']);
  });
});
