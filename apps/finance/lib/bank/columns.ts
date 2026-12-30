// What a column of a bank's file is. Shared by the screen and the server.

export const ROLES_OF_COLUMNS = [
  "none",
  "day",
  "text",
  "amount",
  "in",
  "out",
  "side",
  "fee",
  "balance",
  "reference",
  "number",
] as const;
export type ColumnRole = (typeof ROLES_OF_COLUMNS)[number];

/** One role for each column, and how the file writes a day. */
export type Columns = { roles: ColumnRole[]; order: "dmy" | "mdy" };

export type StatementLine = {
  day: string;
  /** In the smallest unit; more than zero came in. */
  amount: number;
  text: string;
  reference: string | null;
  /** The number the bank gave this line. */
  ref: string | null;
};
export type Statement = {
  source: string;
  from: string | null;
  to: string | null;
  opening: number | null;
  closing: number | null;
  lines: StatementLine[];
  leftOut: { line: number; why: string }[];
};
/** A list with columns, as somebody has to look at it. */
export type FileTable = {
  heads: string[];
  /** The first value of each column. */
  first: string[];
  columns: Columns;
  header: string;
};
export type ReadFile = {
  statement: Statement;
  table: FileTable | null;
  /** Without an answer to this it cannot be brought in. */
  problem: string | null;
  /** Something to look at first. */
  notice?: string | null;
};
