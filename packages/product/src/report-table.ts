// The shape of every report (SPEC.md 8.4, 9.4): one table that the screen, the PDF and
// the Excel export all render, so exports match the screen for the same filters.
export type Period = { from: string; to: string };
export type MoneyCell = { minor: number; currency: string };
export type Cell = string | MoneyCell;
export type ReportTable = {
  /** File name stem for downloads. */
  slug: string;
  title: string;
  subtitle: string;
  columns: { label: string; numeric?: boolean }[];
  rows: Cell[][];
  total?: Cell[];
};
