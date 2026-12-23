import type { IClausePattern } from './baseline-migrations.types';

export const BASELINE_USAGE =
  'Uso: pnpm db:baseline [--confirm] [--allow-unverified]\n  Sem --confirm só mostra o que seria registrado.';

export const BASELINE_FLAGS = ['--confirm', '--allow-unverified'];

export const ALTER_TABLE = /ALTER TABLE\s+(?:ONLY\s+)?(?:"public"\.)?"(\w+)"\s+([^;]*);/gi;
export const CLAUSE_PATTERNS: IClausePattern[] = [
  { pattern: /ADD COLUMN\s+(?:IF NOT EXISTS\s+)?"(\w+)"/gi, kind: 'column', exists: true },
  { pattern: /DROP COLUMN\s+(?:IF EXISTS\s+)?"(\w+)"/gi, kind: 'column', exists: false },
  { pattern: /ADD CONSTRAINT\s+"(\w+)"/gi, kind: 'constraint', exists: true },
  { pattern: /DROP CONSTRAINT\s+(?:IF EXISTS\s+)?"(\w+)"/gi, kind: 'constraint', exists: false },
];
export const CREATE_TABLE = /CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:"public"\.)?"(\w+)"/gi;
export const DROP_TABLE = /DROP TABLE\s+(?:IF EXISTS\s+)?(?:"public"\.)?"(\w+)"/gi;
export const CREATE_INDEX =
  /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF NOT EXISTS\s+)?"(\w+)"\s+ON\s+(?:"public"\.)?"(\w+)"/gi;
export const DROP_INDEX = /DROP INDEX\s+(?:IF EXISTS\s+)?(?:"public"\.)?"(\w+)"/gi;
