export interface IDbColumnRow {
  name: string;
  type: string;
  notNull: boolean;
}

export interface IDbConstraintNameRow {
  name: string;
}

export interface IDbConstraintRow {
  kind: string;
  name: string;
  definition: string;
}
