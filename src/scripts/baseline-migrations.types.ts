export interface IMigrationHashRow {
  hash: string;
}

export type SchemaObjectKind = 'table' | 'column' | 'index' | 'constraint';

export interface ISchemaEffect {
  kind: SchemaObjectKind;
  table: string;
  name: string;
  exists: boolean;
}

export interface IMigrationSource {
  tag: string;
  sql: string;
}

export interface IMigrationSentinels {
  tag: string;
  sentinels: ISchemaEffect[];
}

export interface ISentinelFailure {
  tag: string;
  sentinel: ISchemaEffect;
}

export interface IBaselineArgs {
  confirm: boolean;
  allowUnverified: boolean;
}

export interface IBaselinePlanItem {
  tag: string;
  hash: string;
  when: number;
  registered: boolean;
}

export interface IClausePattern {
  pattern: RegExp;
  kind: SchemaObjectKind;
  exists: boolean;
}

export interface IPositionedEffect {
  position: number;
  effect: ISchemaEffect;
}
