// The shape of every report (SPEC.md 8.4, 9.4): one table that the screen, the PDF and
// the Excel export all render, so exports match the screen for the same filters.
export type Period = { from: string; to: string };
export type MoneyCell = { minor: number; currency: string };
/** A plain number is a count: "1,204" on screen and paper, a number in Excel. */
export type Cell = string | number | MoneyCell;
export type ReportTable = {
  /** File name stem for downloads. */
  slug: string;
  title: string;
  subtitle: string;
  columns: { label: string; numeric?: boolean }[];
  rows: Cell[][];
  total?: Cell[];
  /** Instead of `total`: one line for each currency, which are never added together. */
  totals?: Cell[][];
};

export const totalRows = (table: Pick<ReportTable, "total" | "totals">): Cell[][] =>
  table.totals ?? (table.total ? [table.total] : []);
