// One report as data. The screen, the PDF and the Excel file are all made from it, so they
// always show the same figures (FIN-08, FIN-30).

export type Value =
  | null
  | string
  /** In the currency of the report, unless it says its own. */
  | { minor: number; currency?: string }
  | { count: number }
  | { percent: number }
  | { day: string };

export type Column = {
  label: string;
  /** "text" stands on the left, everything else on the right; days on the left. */
  kind: "text" | "money" | "count" | "share" | "day";
  /** Left out where there is little room, as on a phone. */
  wide?: boolean;
};

export type Row = {
  /**
   * head: the name of a part. sum: what a part comes to. result: the figure the report is
   * about. line: everything else.
   */
  look: "head" | "line" | "sum" | "result";
  cells: Value[];
  /** Where each figure opens, cell by cell. */
  links?: (string | null)[];
};

export type Sheet = {
  /** For the name of the file. */
  slug: string;
  title: string;
  /** The time it is about: "On 30 Dec 2026". */
  when: string;
  /** Its currency, and how invoices count. */
  how: string;
  currency: string;
  columns: Column[];
  /**
   * Money in and money out, or what was billed and paid: on a phone these two columns (by their
   * place) are one, with a minus for the second.
   */
  oneOnPhone?: [plus: number, minus: number];
  rows: Row[];
  /** Under the list, on every page of it. */
  foot: Row[];
  /** A list, shown ten rows at a time. A report that is read as one page is shown whole. */
  list: boolean;
  /** One figure more, explained: how two numbers belong together. */
  extra?: { title: string; rows: [label: string, minor: number, strong?: boolean][] };
  note?: string;
};

export const money = (minor: number, currency?: string): Value =>
  currency ? { minor, currency } : { minor };
/** Nothing instead of a zero. */
export const some = (minor: number, currency?: string): Value =>
  minor === 0 ? null : money(minor, currency);

export const fileName = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "report";
