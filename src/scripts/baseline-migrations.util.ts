import type {
  IBaselineArgs,
  IMigrationSentinels,
  IMigrationSource,
  ISchemaEffect,
} from './baseline-migrations.types';

export const BASELINE_USAGE =
  'Uso: pnpm db:baseline [--confirm] [--allow-unverified]\n  Sem --confirm só mostra o que seria registrado.';

const ALTER_TABLE = /ALTER TABLE\s+(?:ONLY\s+)?(?:"public"\.)?"(\w+)"\s+([^;]*);/gi;
const CLAUSE_PATTERNS: { pattern: RegExp; kind: ISchemaEffect['kind']; exists: boolean }[] = [
  { pattern: /ADD COLUMN\s+(?:IF NOT EXISTS\s+)?"(\w+)"/gi, kind: 'column', exists: true },
  { pattern: /DROP COLUMN\s+(?:IF EXISTS\s+)?"(\w+)"/gi, kind: 'column', exists: false },
  { pattern: /ADD CONSTRAINT\s+"(\w+)"/gi, kind: 'constraint', exists: true },
  { pattern: /DROP CONSTRAINT\s+(?:IF EXISTS\s+)?"(\w+)"/gi, kind: 'constraint', exists: false },
];
const CREATE_TABLE = /CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:"public"\.)?"(\w+)"/gi;
const DROP_TABLE = /DROP TABLE\s+(?:IF EXISTS\s+)?(?:"public"\.)?"(\w+)"/gi;
const CREATE_INDEX =
  /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF NOT EXISTS\s+)?"(\w+)"\s+ON\s+(?:"public"\.)?"(\w+)"/gi;
const DROP_INDEX = /DROP INDEX\s+(?:IF EXISTS\s+)?(?:"public"\.)?"(\w+)"/gi;

interface IPositionedEffect {
  position: number;
  effect: ISchemaEffect;
}

// Só lê o que o SQL declara literalmente (drizzle-kit e migrations escritas à mão); DO com EXECUTE dinâmico fica de fora.
export function parseSchemaEffects(sql: string): ISchemaEffect[] {
  const found: IPositionedEffect[] = [];

  for (const match of sql.matchAll(CREATE_TABLE)) {
    const name = match[1]!;
    found.push({
      position: match.index!,
      effect: { kind: 'table', table: name, name, exists: true },
    });
  }
  for (const match of sql.matchAll(DROP_TABLE)) {
    const name = match[1]!;
    found.push({
      position: match.index!,
      effect: { kind: 'table', table: name, name, exists: false },
    });
  }
  for (const match of sql.matchAll(CREATE_INDEX)) {
    found.push({
      position: match.index!,
      effect: { kind: 'index', table: match[2]!, name: match[1]!, exists: true },
    });
  }
  for (const match of sql.matchAll(DROP_INDEX)) {
    found.push({
      position: match.index!,
      effect: { kind: 'index', table: '', name: match[1]!, exists: false },
    });
  }
  for (const alter of sql.matchAll(ALTER_TABLE)) {
    const table = alter[1]!;
    for (const { pattern, kind, exists } of CLAUSE_PATTERNS) {
      for (const clause of alter[2]!.matchAll(pattern)) {
        found.push({
          position: alter.index! + alter[0].indexOf(clause[0]),
          effect: { kind, table, name: clause[1]!, exists },
        });
      }
    }
  }

  return found.sort((a, b) => a.position - b.position).map((item) => item.effect);
}

const keyOf = (effect: ISchemaEffect) => `${effect.kind}:${effect.name}`;

// Um objeto que uma migration posterior removeu (ou recriou) não pode ser sentinela da anterior.
export function deriveSentinels(sources: IMigrationSource[]): IMigrationSentinels[] {
  const perMigration = sources.map((source) => ({
    tag: source.tag,
    effects: parseSchemaEffects(source.sql),
  }));

  const finalState = new Map<string, boolean>();
  for (const { effects } of perMigration) {
    for (const effect of effects) finalState.set(keyOf(effect), effect.exists);
  }

  return perMigration.map(({ tag, effects }) => {
    const seen = new Set<string>();
    const sentinels: ISchemaEffect[] = [];
    for (const effect of effects) {
      const key = `${keyOf(effect)}:${effect.exists}`;
      if (seen.has(key) || finalState.get(keyOf(effect)) !== effect.exists) continue;
      seen.add(key);
      sentinels.push(effect);
    }
    return { tag, sentinels };
  });
}

export function parseBaselineArgs(args: string[]): IBaselineArgs {
  const known = ['--confirm', '--allow-unverified'];
  if (args.some((arg) => !known.includes(arg))) throw new Error(BASELINE_USAGE);
  return {
    confirm: args.includes('--confirm'),
    allowUnverified: args.includes('--allow-unverified'),
  };
}
